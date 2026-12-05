import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import { Field, PageHeader } from "../components/ui";
import Pagination from "../components/Pagination";
import { useAuth } from "../context/AuthContext";
import { useDebouncedSearch } from "../hooks/useDebouncedSearch";
import TimeInput12 from "../components/TimeInput12";
import { examHeading, formatTimeRange, shiftLabel, SHIFT_OPTIONS } from "../utils/examFormat";
import DateInput from "../components/DateInput";
import { formatDate, toDateInput } from "../utils/date";

function downloadName(name, student, wholeClass) {
  const examName = String(name || "exam").replace(/[^a-z\d_-]/gi, "_");
  if (wholeClass) return `class-admit-cards-${examName}.pdf`;
  return student ? `admit-card-${student.admissionNo || student._id}-${examName}.pdf` : `admit-card-${examName}.pdf`;
}

// Admin without a student → the whole class in one PDF. Student → their own card.
async function downloadAdmitCard(group, student, role) {
  const params = role === "admin" && student?._id ? `?studentId=${encodeURIComponent(student._id)}` : "";
  const response = await api.get(`/exams/${group._id}/admit-cards/pdf${params}`, { responseType: "blob" });
  const url = URL.createObjectURL(response.data);
  const link = document.createElement("a");
  link.href = url;
  link.download = downloadName(group.title || group.name, student, role === "admin" && !student);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function displayDate(value) {
  return formatDate(value, "To be announced");
}


export default function AdmitCards() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const queryClient = useQueryClient();
  const [classId, setClassId] = useState("");
  const [groupId, setGroupId] = useState("");
  const [downloading, setDownloading] = useState("");
  const [studentSearch, setStudentSearch] = useState("");
  const [studentPage, setStudentPage] = useState(1);
  const [scheduleDates, setScheduleDates] = useState({});
  const [scheduleTimes, setScheduleTimes] = useState({});
  const [scheduleShifts, setScheduleShifts] = useState({});
  const [scheduleEndTimes, setScheduleEndTimes] = useState({});
  const [downloadError, setDownloadError] = useState("");
  const debouncedStudentSearch = useDebouncedSearch(studentSearch, () => setStudentPage(1));

  const classes = useQuery({
    queryKey: ["classes"],
    queryFn: () => api.get("/classes").then((response) => response.data),
    enabled: isAdmin,
  });
  const accessUpdate = useMutation({
    mutationFn: ({ examId, ...body }) => api.put(`/exams/${examId}/admit-card-access`, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admit-card-groups"] }),
    onError: (error) => setDownloadError(error.response?.data?.error || "Could not update admit card access."),
  });
  const scheduleUpdate = useMutation({
    mutationFn: ({ examId, date, shift, time, endTime }) => api.put(`/exams/${examId}/admit-card-schedule`, { date: date || null, shift: shift ? Number(shift) : null, time: time || null, endTime: endTime || null }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admit-card-groups"] }),
  });
  const groups = useQuery({
    queryKey: ["admit-card-groups", user?.role, classId],
    queryFn: () => api.get("/exams/admit-cards", { params: isAdmin ? { class: classId } : {} }).then((response) => response.data),
    enabled: !isAdmin || Boolean(classId),
  });
  const students = useQuery({
    queryKey: ["admit-card-students", classId, debouncedStudentSearch, studentPage],
    queryFn: async ({ signal }) => {
      const response = await api.get("/students", {
        params: {
          class: classId,
          ...(debouncedStudentSearch && { q: debouncedStudentSearch }),
          page: studentPage,
          limit: 25,
        },
        signal,
      });
      return { items: response.data, total: Number(response.headers["x-total-count"] || 0) };
    },
    enabled: isAdmin && Boolean(classId && groupId),
  });
  const studentGroups = !isAdmin ? groups.data || [] : [];
  const adminGroups = isAdmin ? groups.data || [] : [];
  const selectedGroup = (isAdmin ? adminGroups : studentGroups).find((group) => group._id === groupId);
  const accessIds = new Set(selectedGroup?.accessStudentIds || []);

  useEffect(() => {
    setScheduleDates(Object.fromEntries((selectedGroup?.subjects || []).map((subject) => [
      subject.examId,
      toDateInput(subject.date),
    ])));
    setScheduleShifts(Object.fromEntries((selectedGroup?.subjects || []).map((subject) => [
      subject.examId,
      subject.shift ? String(subject.shift) : "",
    ])));
    setScheduleTimes(Object.fromEntries((selectedGroup?.subjects || []).map((subject) => [
      subject.examId,
      subject.time || "",
    ])));
    setScheduleEndTimes(Object.fromEntries((selectedGroup?.subjects || []).map((subject) => [
      subject.examId,
      subject.endTime || "",
    ])));
  }, [selectedGroup]);

  async function saveSchedule(examId) {
    setDownloadError("");
    const time = scheduleTimes[examId] || "";
    const endTime = scheduleEndTimes[examId] || "";
    if (time && endTime && endTime <= time) {
      setDownloadError("The exam end time must be after the start time.");
      return;
    }
    try {
      await scheduleUpdate.mutateAsync({
        examId,
        date: scheduleDates[examId] || "",
        shift: scheduleShifts[examId] || "",
        time,
        endTime,
      });
    } catch (error) {
      setDownloadError(error.response?.data?.error || "Could not update the exam date.");
    }
  }

  async function issueCard(group, student) {
    setDownloadError("");
    setDownloading(student?._id || "class");
    try {
      await downloadAdmitCard(group, student, user?.role);
    } catch (error) {
      let message = error.response?.data?.error;
      // Errors on a blob request arrive as a Blob holding the JSON body.
      if (!message && error.response?.data instanceof Blob) {
        try { message = JSON.parse(await error.response.data.text()).error; } catch { /* keep the generic message */ }
      }
      setDownloadError(message || "Could not generate the admit card.");
    } finally {
      setDownloading("");
    }
  }

  function setAccess(body) {
    setDownloadError("");
    accessUpdate.mutate({ examId: selectedGroup._id, ...body });
  }

  return (
    <div>
      <PageHeader
        title="Admit Cards"
        subtitle={isAdmin
          ? "Update exam dates, print the whole class's admit cards at once, and give each student access as their card is handed over."
          : "View your scheduled subjects and download the complete admit card."}
      />

      {downloadError && <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{downloadError}</p>}

      {isAdmin ? (
        <div className="space-y-4">
          <section className="card grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Class">
              <select className="input w-full" value={classId} onChange={(event) => {
                setClassId(event.target.value);
                setGroupId("");
                setStudentSearch("");
                setStudentPage(1);
              }}>
                <option value="">Select class</option>
                {classes.data?.map((schoolClass) => <option key={schoolClass._id} value={schoolClass._id}>{schoolClass.name} · Section {schoolClass.section || "A"}</option>)}
              </select>
            </Field>
            <Field label="Exam group">
              <select className="input w-full" value={groupId} onChange={(event) => {
                setGroupId(event.target.value);
                setStudentSearch("");
                setStudentPage(1);
              }} disabled={!classId || groups.isLoading}>
                <option value="">Select exam group</option>
                {adminGroups.map((group) => <option key={group._id} value={group._id}>{examHeading(group)}</option>)}
              </select>
            </Field>
            {groupId && <Field label="Find student">
              <input className="input w-full" value={studentSearch} onChange={(event) => setStudentSearch(event.target.value)} placeholder="Name, registration no. or roll" />
            </Field>}
          </section>

          {classes.isError && <p role="alert" className="text-sm text-red-600">{classes.error.response?.data?.error || "Could not load classes."}</p>}
          {groups.isLoading && classId && <div className="card text-sm text-slate-500">Loading exam groups…</div>}
          {groups.isError && <p role="alert" className="text-sm text-red-600">{groups.error.response?.data?.error || "Could not load exam groups."}</p>}
          {groupId && students.isError && <p role="alert" className="text-sm text-red-600">{students.error.response?.data?.error || "Could not load students."}</p>}
          {groupId && !students.isLoading && students.data?.total === 0 && <div className="card text-sm text-slate-500">No students match this search in the selected class.</div>}

          {selectedGroup && <section className="card p-0 overflow-x-auto">
            <div className="flex flex-wrap items-start justify-between gap-3 p-4">
              <div>
                <h2 className="text-lg font-semibold">{examHeading(selectedGroup)}</h2>
                <p className="text-sm text-slate-500">{selectedGroup.class?.name} · Section {selectedGroup.class?.section || "A"} · {selectedGroup.subjects.length} subject{selectedGroup.subjects.length === 1 ? "" : "s"}</p>
              </div>

            </div>
            <table className="w-full">
              <thead className="bg-gray-50"><tr><th className="th">Subject</th><th className="th">Subject code</th><th className="th">Exam date</th><th className="th">Shift</th><th className="th">Exam time</th><th className="th">Update schedule</th></tr></thead>
              <tbody>{selectedGroup.subjects.map((subject) => (
                <tr key={subject.examId} className="border-t border-gray-100">
                  <td className="td">{subject.name}</td>
                  <td className="td">{subject.code || "—"}</td>
                  <td className="td">{displayDate(subject.date)}</td>
                  <td className="td whitespace-nowrap">{shiftLabel(subject.shift)}</td>
                  <td className="td whitespace-nowrap">{formatTimeRange(subject.time, subject.endTime)}</td>
                  <td className="td">
                    <div className="flex min-w-[24rem] flex-wrap items-end gap-2">
                      <DateInput
                        aria-label={`Exam date for ${subject.name}`}
                        wrapperClassName="relative block w-40"
                        value={scheduleDates[subject.examId] ?? ""}
                        onChange={(date) => setScheduleDates((current) => ({ ...current, [subject.examId]: date }))}
                      />
                      <div>
                        <span className="mb-1 block text-xs text-slate-500">Shift</span>
                        <select
                          className="input"
                          aria-label={`Shift for ${subject.name}`}
                          value={scheduleShifts[subject.examId] ?? ""}
                          onChange={(event) => setScheduleShifts((current) => ({ ...current, [subject.examId]: event.target.value }))}
                        >
                          <option value="">Not set</option>
                          {SHIFT_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                        </select>
                      </div>
                      <div>
                        <span className="mb-1 block text-xs text-slate-500">Start time</span>
                        <TimeInput12
                          label={`Start time for ${subject.name}`}
                          value={scheduleTimes[subject.examId] ?? ""}
                          onChange={(time) => setScheduleTimes((current) => ({ ...current, [subject.examId]: time }))}
                        />
                      </div>
                      <div>
                        <span className="mb-1 block text-xs text-slate-500">End time</span>
                        <TimeInput12
                          label={`End time for ${subject.name}`}
                          value={scheduleEndTimes[subject.examId] ?? ""}
                          onChange={(endTime) => setScheduleEndTimes((current) => ({ ...current, [subject.examId]: endTime }))}
                        />
                      </div>
                      <button
                        type="button"
                        className="btn-ghost"
                        disabled={scheduleUpdate.isPending ||
                          (scheduleDates[subject.examId] || "") === toDateInput(subject.date) &&
                          (scheduleShifts[subject.examId] || "") === (subject.shift ? String(subject.shift) : "") &&
                          (scheduleTimes[subject.examId] || "") === (subject.time || "") &&
                          (scheduleEndTimes[subject.examId] || "") === (subject.endTime || "")}
                        onClick={() => saveSchedule(subject.examId)}
                      >{scheduleUpdate.isPending ? "Saving…" : "Save"}</button>
                    </div>
                  </td>
                </tr>
              ))}</tbody>
            </table>
            <p className="p-4 text-xs text-slate-500">Cards are generated with the latest saved student details and exam schedule. Update and save each subject's date, shift, start time, and end time together.</p>
          </section>}

          {selectedGroup && <section className="card p-0 overflow-x-auto">
            <div className="flex flex-wrap items-start justify-between gap-3 p-4">
              <div>
                <h2 className="text-lg font-semibold">Print & distribute</h2>
                <p className="text-sm text-slate-500">Print every card in one go, then tick each student as their card is handed over. Only ticked students can download their card from their own login.</p>
                <p className="mt-1 text-sm font-medium text-slate-700">{accessIds.size} of {students.data?.total ?? "—"} students have access</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-primary justify-center" disabled={Boolean(downloading)} onClick={() => issueCard(selectedGroup, null)}>
                  {downloading === "class" ? "Preparing PDF…" : "Download whole class admit cards"}
                </button>
                <button type="button" className="btn-ghost" disabled={accessUpdate.isPending} onClick={() => confirm("Give every student in this class access to download their admit card?") && setAccess({ all: true, granted: true })}>Give access to all</button>
                <button type="button" className="btn-ghost text-red-600" disabled={accessUpdate.isPending || !accessIds.size} onClick={() => confirm("Take back admit card access from every student in this class?") && setAccess({ all: true, granted: false })}>Remove access from all</button>
              </div>
            </div>
            <table className="w-full">
              <thead className="bg-gray-50"><tr><th className="th">Roll No.</th><th className="th">Student</th><th className="th">Registration No.</th><th className="th">Card given / access</th><th className="th">Admit card</th></tr></thead>
              <tbody>
                {students.data?.items?.map((student) => {
                  const hasAccess = accessIds.has(student._id);
                  return <tr key={student._id} className="border-t border-gray-100">
                    <td className="td">{student.rollNo || "—"}</td>
                    <td className="td">{student.user?.name || "—"}</td>
                    <td className="td font-mono text-xs">{student.admissionNo}</td>
                    <td className="td">
                      <label className="inline-flex cursor-pointer items-center gap-2">
                        <input type="checkbox" className="h-4 w-4 accent-green-700" checked={hasAccess} disabled={accessUpdate.isPending} onChange={(event) => setAccess({ students: [student._id], granted: event.target.checked })} />
                        <span className={`rounded px-2 py-0.5 text-xs ${hasAccess ? "bg-green-100 text-green-700" : "bg-slate-100 text-slate-600"}`}>{hasAccess ? "Given · can download" : "Not given"}</span>
                      </label>
                    </td>
                    <td className="td"><button type="button" className="text-brand-700 hover:underline disabled:opacity-50" disabled={Boolean(downloading)} onClick={() => issueCard(selectedGroup, student)}>{downloading === student._id ? "Preparing…" : "Download / reissue"}</button></td>
                  </tr>;
                })}
                {students.isLoading && <tr><td className="td text-center text-slate-500" colSpan="5">Loading students…</td></tr>}
              </tbody>
            </table>
            <Pagination page={studentPage} total={students.data?.total || 0} limit={25} onChange={setStudentPage} />
          </section>}

          {!classId && <div className="card text-sm text-slate-500">Select a class to manage and issue its admit cards.</div>}
          {classId && !groups.isLoading && !groups.isError && !adminGroups.length && <div className="card text-sm text-slate-500">No exam groups are available for this class yet.</div>}
        </div>
      ) : (
        <div className="space-y-4">
          {groups.isLoading && <div className="card text-sm text-slate-500">Loading admit cards…</div>}
          {groups.isError && <div role="alert" className="card text-sm text-red-600">{groups.error.response?.data?.error || "Could not load admit cards."}</div>}
          {studentGroups.map((group) => (
            <section key={group._id} className="card p-0 overflow-x-auto">
              <div className="flex flex-wrap items-start justify-between gap-3 p-4">
                <div>
                  <h2 className="text-lg font-semibold">{examHeading(group)}</h2>
                  <p className="text-sm text-slate-500">{group.class?.name} · Section {group.class?.section || "A"}</p>
                </div>
                {group.accessGranted
                  ? <button type="button" className="btn-primary justify-center" disabled={Boolean(downloading)} onClick={() => issueCard(group, null)}>{downloading ? "Preparing PDF…" : "Download whole admit card"}</button>
                  : <p className="max-w-xs rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">Your admit card has not been issued yet. You can download it once the school hands it over to you.</p>}
              </div>
              <table className="w-full">
                <thead className="bg-gray-50"><tr><th className="th">Subject</th><th className="th">Subject code</th><th className="th">Exam date</th><th className="th">Shift</th><th className="th">Exam time</th></tr></thead>
                <tbody>{group.subjects.map((subject) => (
                  <tr key={subject.examId} className="border-t border-gray-100">
                    <td className="td">{subject.name}</td>
                    <td className="td">{subject.code || "—"}</td>
                    <td className="td">{displayDate(subject.date)}</td>
                    <td className="td whitespace-nowrap">{shiftLabel(subject.shift)}</td>
                    <td className="td whitespace-nowrap">{formatTimeRange(subject.time, subject.endTime)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </section>
          ))}
          {!groups.isLoading && !groups.isError && !studentGroups.length && <div className="card text-center text-sm text-slate-500">No admit cards are available for your class yet.</div>}
        </div>
      )}
    </div>
  );
}
