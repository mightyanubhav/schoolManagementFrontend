import { Fragment, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import { Field, Modal, PageHeader } from "../components/ui";
import Pagination from "../components/Pagination";
import { useAuth } from "../context/AuthContext";
import { useDebouncedSearch } from "../hooks/useDebouncedSearch";
import TimeInput12 from "../components/TimeInput12";
import { examHeading, SHIFT_OPTIONS } from "../utils/examFormat";
import DateInput from "../components/DateInput";
import { formatDate } from "../utils/date";

function createBlankExam() {
  const date = new Date();
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);
  return {
    name: "",
    term: "",
    // Left blank on purpose: the user must choose a session (or "no session") before creating the exam.
    session: "",
    class: "",
    subjects: [{ subject: "", date: localDate, shift: "", time: "", endTime: "", maxMarks: "100", passMarks: "33" }],
  };
}

// A few sessions around the current one (sessions run April–March).
function sessionOptions() {
  const today = new Date();
  const current = today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1;
  return [current - 1, current, current + 1].map((year) => `${year}-${year + 1}`);
}

const NO_SESSION = "none";

function percentage(marks, maxMarks) {
  return maxMarks ? marks / maxMarks * 100 : 0;
}

export default function Exams() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const canManageExams = isAdmin || user?.role === "teacher";
  const qc = useQueryClient();
  const [tab, setTab] = useState(canManageExams ? "exams" : "results");
  const [classFilter, setClassFilter] = useState("");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedSearch(search, () => setPage(1));
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [studentEntries, setStudentEntries] = useState([]);
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [markSearch, setMarkSearch] = useState("");
  const [markFilter, setMarkFilter] = useState("all");
  const [expandedResultKey, setExpandedResultKey] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(createBlankExam);

  const classes = useQuery({ queryKey: ["classes"], queryFn: () => api.get("/classes").then(r => r.data), enabled: user?.role !== "student" });
  const subjects = useQuery({ queryKey: ["subjects"], queryFn: () => api.get("/subjects").then(r => r.data), enabled: canManageExams });
  // Parents see published per-subject result records for their children.
  const exams = useQuery({
    queryKey: ["exams", classFilter, page],
    queryFn: async () => {
      const response = await api.get("/exams", { params: { ...(classFilter && { class: classFilter }), status: "published", page, limit: 25 } });
      return { items: response.data, total: Number(response.headers["x-total-count"] || 0) };
    },
    enabled: user?.role === "parent",
  });
  const examGroups = useQuery({
    queryKey: ["exam-groups", classFilter],
    queryFn: () => api.get("/exams/groups", { params: classFilter ? { class: classFilter } : {} }).then((response) => response.data),
    enabled: canManageExams,
  });
  const groupRoster = useQuery({
    queryKey: ["exam-group-roster", selectedGroupId],
    queryFn: () => api.get(`/exams/groups/${selectedGroupId}/roster`).then((response) => response.data),
    enabled: canManageExams && !!selectedGroupId && tab === "marks",
  });
  const studentGroupMarks = useQuery({
    queryKey: ["exam-group-student-marks", selectedGroupId, selectedStudentId],
    queryFn: () => api.get(`/exams/groups/${selectedGroupId}/students/${selectedStudentId}/marks`).then((response) => response.data),
    enabled: canManageExams && studentModalOpen && !!selectedGroupId && !!selectedStudentId,
  });
  const consolidatedResults = useQuery({
    queryKey: ["consolidated-exam-results", user?.role, classFilter],
    queryFn: () => api.get("/exams/results/consolidated", { params: user?.role === "admin" && classFilter ? { class: classFilter } : {} }).then((response) => response.data),
    enabled: tab === "results" && user?.role === "student",
  });
  const adminStudentResults = useQuery({
    queryKey: ["admin-consolidated-student-results", classFilter, debouncedSearch, page],
    queryFn: async ({ signal }) => {
      const response = await api.get("/exams/results/consolidated/students", { params: {
        ...(classFilter && { class: classFilter }),
        ...(debouncedSearch && { q: debouncedSearch }),
        page,
        limit: 25,
      }, signal });
      return { items: response.data, total: Number(response.headers["x-total-count"] || 0) };
    },
    // Admins see every class; teachers see declared results for their assigned classes.
    enabled: tab === "results" && canManageExams,
  });
  useEffect(() => {
    if (!studentGroupMarks.data) return;
    setStudentEntries(studentGroupMarks.data.subjects.map((subject) => ({
      ...subject,
      marks: subject.marks === "" ? "" : String(subject.marks),
    })));
  }, [studentGroupMarks.data, studentModalOpen]);

  const createExam = useMutation({
    mutationFn: (body) => api.post("/exams/groups", body),
    onSuccess: ({ data }) => {
      qc.invalidateQueries({ queryKey: ["exams"] });
      qc.invalidateQueries({ queryKey: ["exam-groups"] });
      setOpen(false);
      setForm(createBlankExam());
      setClassFilter(data.class);
      setPage(1);
      setSelectedGroupId(data._id);
      setTab("marks");
    },
  });
  const saveStudentMarks = useMutation({
    mutationFn: ({ groupId, studentId, body }) => api.put(`/exams/groups/${groupId}/students/${studentId}/marks`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["exam-group-roster", selectedGroupId] });
      qc.invalidateQueries({ queryKey: ["exam-group-student-marks", selectedGroupId, selectedStudentId] });
      qc.invalidateQueries({ queryKey: ["exam-groups"] });
      qc.invalidateQueries({ queryKey: ["exams"] });
      setStudentModalOpen(false);
    },
  });
  const publish = useMutation({
    mutationFn: (groupId) => api.put(`/exams/groups/${groupId}/publish`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["exams"] });
      qc.invalidateQueries({ queryKey: ["exam-groups"] });
      qc.invalidateQueries({ queryKey: ["exam-group-roster", selectedGroupId] });
      qc.invalidateQueries({ queryKey: ["admin-consolidated-student-results"] });
      qc.invalidateQueries({ queryKey: ["consolidated-exam-results"] });
    },
  });
  const unpublish = useMutation({
    mutationFn: (groupId) => api.put(`/exams/groups/${groupId}/unpublish`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["exams"] });
      qc.invalidateQueries({ queryKey: ["exam-groups"] });
      qc.invalidateQueries({ queryKey: ["exam-group-roster", selectedGroupId] });
      qc.invalidateQueries({ queryKey: ["admin-consolidated-student-results"] });
      qc.invalidateQueries({ queryKey: ["consolidated-exam-results"] });
    },
  });
  const deleteExam = useMutation({
    mutationFn: (groupId) => api.delete(`/exams/groups/${groupId}`),
    onSuccess: (_, groupId) => {
      if (selectedGroupId === groupId) setSelectedGroupId("");
      qc.invalidateQueries({ queryKey: ["exams"] });
      qc.invalidateQueries({ queryKey: ["exam-groups"] });
    },
  });

  const availableSubjects = subjects.data?.filter((subject) =>
    subject.class?._id === form.class
  ) || [];

  const examItems = exams.data?.items || [];
  const groupItems = examGroups.data || [];
  const publishedExams = examItems.filter((exam) => exam.status === "published");
  const resultRecords = useMemo(() => publishedExams.flatMap((exam) =>
    (exam.marks || []).map((entry) => {
      const maxMarks = exam.maxMarks || entry.maxMarks || 100;
      return {
        exam,
        entry,
        student: entry.student,
        maxMarks,
        percentage: entry.attendance === "absent" ? 0 : percentage(entry.marks, maxMarks),
      };
    })
  ), [publishedExams]);
  const visibleResults = resultRecords.filter((record) => {
    const text = `${record.student?.user?.name || ""} ${record.student?.admissionNo || ""} ${record.student?.rollNo || ""} ${record.exam.name} ${record.exam.subject?.name || ""} ${record.exam.class?.name || ""} ${record.exam.class?.section || ""}`.toLowerCase();
    return (!classFilter || record.exam.class?._id === classFilter) && text.includes(search.toLowerCase());
  });
  const visibleGroups = groupItems.filter((group) => {
    const text = `${group.name} ${group.term || ""} ${group.subjects.map((subject) => subject.name).join(" ")} ${group.class?.name || ""} ${group.class?.section || ""}`.toLowerCase();
    return text.includes(search.toLowerCase());
  }) || [];
  const invalidTimeRow = form.subjects.findIndex((subject) => subject.time && subject.endTime && subject.endTime <= subject.time);

  function submitExam(event) {
    event.preventDefault();
    if (invalidTimeRow !== -1) return;
    createExam.mutate({
      name: form.name,
      term: form.term,
      session: form.session === NO_SESSION ? "" : form.session,
      class: form.class,
      subjects: form.subjects.map((subject) => ({
        ...subject,
        maxMarks: Number(subject.maxMarks),
        passMarks: Number(subject.passMarks),
      })),
    });
  }

  function openStudentMarks(studentId) {
    setSelectedStudentId(studentId);
    setStudentEntries([]);
    setStudentModalOpen(true);
    saveStudentMarks.reset();
  }

  function submitStudentMarks(event) {
    event.preventDefault();
    saveStudentMarks.mutate({
      groupId: selectedGroupId,
      studentId: selectedStudentId,
      body: {
        subjects: studentEntries.map(({ examId, marks, attendance }) => ({
          examId,
          marks: attendance === "absent" ? 0 : Number(marks),
          attendance,
        })),
      },
    });
  }

  async function downloadReportCard(group) {
    try {
      const query = group.studentId ? `?studentId=${encodeURIComponent(group.studentId)}` : "";
      const response = await api.get(`/exams/results/consolidated/${group._id}/pdf${query}`, { responseType: "blob" });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${canManageExams && !group.studentId ? "class-report-cards" : "report-card"}-${String(group.title || group.name).replace(/[^a-z\d_-]/gi, "_")}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      window.alert("Could not download report card. Please try again.");
    }
  }

  const selectedGroup = groupItems.find((group) => group._id === selectedGroupId);
  const markStudents = groupRoster.data || [];
  const completeMarkCount = markStudents.filter((student) => student.completedSubjects === student.totalSubjects).length;
  const pendingMarkCount = Math.max(0, markStudents.length - completeMarkCount);
  const filteredMarkStudents = markStudents.filter((student) => {
    const query = markSearch.trim().toLowerCase();
    const matchesSearch = !query || `${student.name} ${student.admissionNo} ${student.rollNo || ""}`.toLowerCase().includes(query);
    const complete = student.completedSubjects === student.totalSubjects;
    const matchesFilter = markFilter === "all" || (markFilter === "pending" ? !complete : complete);
    return matchesSearch && matchesFilter;
  });
  const adminResultRows = adminStudentResults.data?.items || [];
  const adminReportCount = adminResultRows.reduce((total, item) => total + item.reportCards.length, 0);

  return (
    <div>
      <PageHeader
        title="Examinations & Results"
        subtitle={isAdmin ? "Set up exams, record marks, and declare student results" : user?.role === "teacher" ? "Manage exams and record marks for your assigned classes and subjects" : "Published examination results"}
        actions={canManageExams && <button className="btn-primary justify-center" onClick={() => { setForm(createBlankExam()); createExam.reset(); setOpen(true); }}>Create exam</button>}
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {canManageExams && <button type="button" className={tab === "exams" ? "btn-primary" : "btn-ghost"} onClick={() => setTab("exams")}>Exams & marks</button>}
        {canManageExams && <button type="button" className={tab === "marks" ? "btn-primary" : "btn-ghost"} onClick={() => setTab("marks")}>Student marks{selectedGroup ? ` · ${selectedGroup.name}` : ""}</button>}
        <button type="button" className={tab === "results" ? "btn-primary" : "btn-ghost"} onClick={() => setTab("results")}>Result records</button>
      </div>

      {tab !== "marks" && <div className={`card mb-4 grid grid-cols-1 gap-3 ${user?.role === "student" ? "" : "sm:grid-cols-2"}`}>
        <Field label="Search"><input className="input w-full" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={tab === "results" && canManageExams ? "Student name, registration number, or roll" : tab === "results" ? "Student, exam, subject, or class" : "Exam, term, subject, or class"} /></Field>
        {user?.role !== "student" && <Field label="Class"><select className="input" value={classFilter} onChange={(event) => { setClassFilter(event.target.value); setPage(1); setSelectedGroupId(""); }}><option value="">All classes</option>{classes.data?.map((schoolClass) => <option key={schoolClass._id} value={schoolClass._id}>{schoolClass.name} · Section {schoolClass.section || "A"}</option>)}</select></Field>}
      </div>}

      {classes.isError && <p role="alert" className="mb-3 text-sm text-red-600">{classes.error.response?.data?.error || "Could not load classes"}</p>}
      {subjects.isError && <p role="alert" className="mb-3 text-sm text-red-600">{subjects.error.response?.data?.error || "Could not load subjects"}</p>}
      {exams.isLoading && <div className="card text-sm text-slate-500">Loading exams…</div>}
      {exams.isError && <p role="alert" className="mb-3 text-sm text-red-600">{exams.error.response?.data?.error || "Could not load exams"}</p>}
      {examGroups.isError && canManageExams && <p role="alert" className="mb-3 text-sm text-red-600">{examGroups.error.response?.data?.error || "Could not load exam groups"}</p>}

      {tab === "exams" && canManageExams && (
        <div className="space-y-4">
          {examGroups.isLoading && <div className="card text-sm text-slate-500">Loading exam groups…</div>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="card"><span className="text-xs text-slate-500">Exam groups shown</span><strong className="mt-1 block text-2xl">{visibleGroups.length}</strong></div>
            <div className="card"><span className="text-xs text-slate-500">Drafts</span><strong className="mt-1 block text-2xl text-amber-700">{visibleGroups.filter((group) => group.status !== "published").length}</strong></div>
            <div className="card"><span className="text-xs text-slate-500">Published</span><strong className="mt-1 block text-2xl text-green-700">{visibleGroups.filter((group) => group.status === "published").length}</strong></div>
          </div>
          <div className="card p-0 overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50"><tr><th className="th">Exam</th><th className="th">Term</th><th className="th">Class</th><th className="th">Subjects</th><th className="th">Date</th><th className="th">Student marks</th><th className="th">Status</th><th className="th">Actions</th></tr></thead>
              <tbody>{visibleGroups.map((group) => <tr key={group._id} className={`border-t border-gray-100 ${selectedGroupId === group._id ? "bg-brand-50/50" : ""}`}>
                <td className="td font-medium">{group.title || group.name}</td><td className="td">{group.term || "—"}</td><td className="td">{group.class?.name} · {group.class?.section || "A"}</td><td className="td">{group.subjects.map((subject) => subject.name).join(", ")}</td><td className="td">{formatDate(group.date)}</td><td className="td">{group.completeStudents || 0} / {group.studentCount || 0} complete</td>
                <td className="td"><span className={`rounded px-2 py-0.5 text-xs ${group.status === "published" ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700"}`}>{group.status}</span></td>
                <td className="td whitespace-nowrap">
                  <button type="button" className="mr-3 text-brand-700 hover:underline" onClick={() => { setSelectedGroupId(group._id); setTab("marks"); setMarkSearch(""); setMarkFilter("all"); }}>Students</button>
                  {isAdmin && (group.status === "published"
                    ? <button type="button" className="mr-3 text-amber-700 hover:underline" onClick={() => confirm("Unpublish every subject in this exam? Students will no longer see the results.") && unpublish.mutate(group._id)}>Unpublish</button>
                    : <button type="button" className="mr-3 text-green-700 hover:underline" onClick={() => publish.mutate(group._id)}>Declare results</button>)}
                  {isAdmin && group.status !== "published" && <button type="button" className="text-red-600 hover:underline" onClick={() => confirm("Delete this entire draft exam group?") && deleteExam.mutate(group._id)}>Delete</button>}
                </td>
              </tr>)}
                {!examGroups.isLoading && !examGroups.isError && !visibleGroups.length && <tr><td className="td text-center text-slate-500" colSpan="8">No exam groups found.</td></tr>}
              </tbody>
            </table>
          </div>
          {publish.isError && <p role="alert" className="text-sm text-red-600">{publish.error.response?.data?.error || "Could not declare results"}</p>}
          {unpublish.isError && <p role="alert" className="text-sm text-red-600">{unpublish.error.response?.data?.error || "Could not unpublish exam group"}</p>}
          {deleteExam.isError && <p role="alert" className="text-sm text-red-600">{deleteExam.error.response?.data?.error || "Could not delete exam group"}</p>}
        </div>
      )}

      {tab === "marks" && canManageExams && (
        <div className="space-y-4">
          <section className="card grid grid-cols-1 gap-4 sm:grid-cols-[minmax(16rem,1fr)_minmax(12rem,2fr)] sm:items-end">
            <Field label="Select exam"><select className="input w-full" value={selectedGroupId} onChange={(event) => { setSelectedGroupId(event.target.value); setMarkSearch(""); setMarkFilter("all"); }}><option value="">Choose an exam</option>{groupItems.map((group) => <option key={group._id} value={group._id}>{group.title || group.name} · {group.class?.name} · {group.subjects.length} subjects</option>)}</select></Field>
            <div className="text-sm text-slate-500">Select a student to enter or update marks for every subject in the exam together. Results become visible only after an administrator declares them.</div>
          </section>
          {!selectedGroupId && <div className="card text-sm text-slate-500">Choose an exam group to select a student.</div>}
          {selectedGroupId && groupRoster.isLoading && <div className="card text-sm text-slate-500">Loading class roster…</div>}
          {groupRoster.isError && <div role="alert" className="card text-sm text-red-600">{groupRoster.error.response?.data?.error || "Could not load class roster"}</div>}
          {selectedGroup && groupRoster.data && <section className="card">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div><h2 className="text-lg font-semibold">{examHeading(selectedGroup)}</h2><p className="text-sm text-slate-500">{selectedGroup.class?.name} · Section {selectedGroup.class?.section || "A"} · {selectedGroup.subjects.length} subjects</p></div>
              {selectedGroup.status === "published" && <span className="rounded bg-green-100 px-2 py-1 text-xs font-medium text-green-700">Results published</span>}
            </div>
            <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl bg-slate-50 p-3"><span className="block text-xs text-slate-500">Students with all subjects marked</span><strong className="text-xl">{completeMarkCount} / {markStudents.length}</strong></div>
              <div className="rounded-xl bg-amber-50 p-3"><span className="block text-xs text-amber-700">Pending</span><strong className="text-xl text-amber-900">{pendingMarkCount}</strong></div>
              <div className="rounded-xl bg-green-50 p-3"><span className="block text-xs text-green-700">Subjects in exam</span><strong className="text-xl text-green-900">{selectedGroup.subjects.length}</strong></div>
            </div>
            <div className="mb-4 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${markStudents.length ? completeMarkCount / markStudents.length * 100 : 0}%` }} /></div>
            <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(14rem,1fr)_12rem]">
              <Field label="Find student"><input className="input w-full" value={markSearch} onChange={(event) => setMarkSearch(event.target.value)} placeholder="Name, registration number, or roll" /></Field>
              <Field label="Show"><select className="input w-full" value={markFilter} onChange={(event) => setMarkFilter(event.target.value)}><option value="all">All students</option><option value="pending">Pending marks</option><option value="complete">All subjects marked</option></select></Field>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50"><tr><th className="th">Roll No.</th><th className="th">Student</th><th className="th">Student ID</th><th className="th">Subjects recorded</th><th className="th">Actions</th></tr></thead>
                <tbody>{filteredMarkStudents.map((student) => <tr key={student._id} className="border-t border-gray-100">
                  <td className="td">{student.rollNo || "—"}</td><td className="td">{student.name}</td><td className="td font-mono text-xs">{student.admissionNo}</td><td className="td">{student.completedSubjects} / {student.totalSubjects}</td>
                  <td className="td"><button type="button" className="text-brand-700 hover:underline" onClick={() => openStudentMarks(student._id)}>{selectedGroup.status === "published" ? "View marks" : student.completedSubjects ? "Edit marks" : "Enter marks"}</button></td>
                </tr>)}
                  {!filteredMarkStudents.length && <tr><td className="td text-center text-slate-500" colSpan="5">No students match this search or filter.</td></tr>}
                </tbody>
              </table>
            </div>
            {isAdmin && selectedGroup.status !== "published" && <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500">{pendingMarkCount ? `${pendingMarkCount} student${pendingMarkCount === 1 ? "" : "s"} still need marks for one or more subjects.` : "Every student has marks or attendance recorded for every subject."}</p>
              <button type="button" className="btn-primary justify-center" disabled={publish.isPending || !markStudents.length} onClick={() => publish.mutate(selectedGroupId)}>{publish.isPending ? "Declaring…" : "Declare all results"}</button>
            </div>}
            {publish.isError && <p role="alert" className="mt-3 text-sm text-red-600">{publish.error.response?.data?.error || "Could not declare results"}</p>}
          </section>}
        </div>
      )}

      {tab === "results" && (
        <div className="space-y-4">
          {canManageExams && <>
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <span>Students with results: <strong>{adminStudentResults.data?.total || 0}</strong></span>
              <span>Report cards on this page: <strong>{adminReportCount}</strong></span>
              <span>Class: <strong>{classes.data?.find((item) => item._id === classFilter)?.name || "All classes"}</strong></span>
            </div>
            {adminStudentResults.isLoading && <div className="card text-sm text-slate-500">Loading student result records…</div>}
            {adminStudentResults.isError && <div role="alert" className="card text-sm text-red-600">{adminStudentResults.error.response?.data?.error || "Could not load student results"}</div>}
            <div className="card p-0 overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50"><tr><th className="th">Student</th><th className="th">Class</th><th className="th">Exam results</th><th className="th">Actions</th></tr></thead>
                <tbody>{adminResultRows.map((item) => {
                  const student = item.student;
                  const expanded = expandedResultKey === student._id;
                  return <Fragment key={student._id}>
                    <tr className="border-t border-gray-100">
                      <td className="td"><div className="font-medium">{student.name}</div><div className="text-xs text-slate-500">ID {student.admissionNo} · Roll {student.rollNo || "—"}</div></td>
                      <td className="td">{student.class?.name} · Section {student.class?.section || "A"}</td>
                      <td className="td">{item.reportCards.length} consolidated report{item.reportCards.length === 1 ? "" : "s"}</td>
                      <td className="td"><button type="button" className="text-brand-700 hover:underline" onClick={() => setExpandedResultKey(expanded ? "" : student._id)}>{expanded ? "Hide results" : "View results"}</button></td>
                    </tr>
                    {expanded && <tr className="border-t border-slate-100 bg-slate-50"><td colSpan="4" className="space-y-3 p-3">
                      {item.reportCards.map((reportCard) => <section key={reportCard._id} className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                        <div className="flex flex-wrap items-center justify-between gap-3 p-3"><div><h3 className="font-semibold">{examHeading(reportCard)}</h3><p className="text-xs text-slate-500">Total {reportCard.totalMarks}/{reportCard.totalMaxMarks} · {reportCard.percentage.toFixed(1)}% · {reportCard.result}{reportCard.division ? ` · ${reportCard.division}` : ""}</p></div><div className="flex flex-wrap gap-2"><button type="button" className="btn-ghost justify-center" onClick={() => downloadReportCard({ ...reportCard, studentId: student._id })}>Student PDF</button><button type="button" className="btn-primary justify-center" onClick={() => downloadReportCard(reportCard)}>Class PDF</button></div></div>
                        <table className="w-full"><thead className="bg-slate-100"><tr><th className="th">Subject</th><th className="th">Full marks</th><th className="th">Pass marks</th><th className="th">Marks</th></tr></thead><tbody>{reportCard.subjects.map((subject) => <tr key={subject.examId} className="border-t border-slate-100"><td className="td">{subject.name}</td><td className="td">{subject.maxMarks}</td><td className="td">{subject.passMarks}</td><td className="td">{subject.attendance === "absent" ? "Absent" : subject.marks}</td></tr>)}</tbody></table>
                      </section>)}
                    </td></tr>}
                  </Fragment>;
                })}
                  {!adminStudentResults.isLoading && !adminStudentResults.isError && !adminResultRows.length && <tr><td className="td py-8 text-center text-slate-500" colSpan="4">No published student results match these filters.</td></tr>}
                </tbody>
              </table>
            </div>
            <Pagination page={page} total={adminStudentResults.data?.total || 0} limit={25} onChange={setPage} />
          </>}
          {user?.role === "student" && <>
            {consolidatedResults.isLoading && <div className="card text-sm text-slate-500">Loading consolidated report cards…</div>}
            {consolidatedResults.isError && <div role="alert" className="card text-sm text-red-600">{consolidatedResults.error.response?.data?.error || "Could not load consolidated results"}</div>}
            {consolidatedResults.data?.map((group) => (
              <section key={group._id} className="card p-0 overflow-x-auto">
                <div className="flex flex-wrap items-start justify-between gap-3 p-4">
                  <div><h2 className="text-lg font-semibold">{examHeading(group)}</h2><p className="text-sm text-slate-500">{group.class?.name} · Section {group.class?.section || "A"}{group.date ? ` · ${formatDate(group.date)}` : ""}</p></div>
                  <button type="button" className="btn-primary justify-center" onClick={() => downloadReportCard(group)}>Download report card</button>
                </div>
                <table className="w-full">
                  <thead className="bg-gray-50"><tr><th className="th">Subject</th><th className="th">Full marks</th><th className="th">Passing marks</th><th className="th">Marks</th></tr></thead>
                  <tbody>{group.subjects.map((subject) => {
                    const score = subject.attendance === "absent" ? 0 : Number(subject.marks || 0);
                    return <tr key={subject.examId} className="border-t border-gray-100"><td className="td">{subject.name}</td><td className="td">{subject.maxMarks}</td><td className="td">{subject.passMarks}</td><td className="td">{subject.attendance === "absent" ? "Absent" : score}</td></tr>;
                  })}
                    <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold"><td className="td">Total / percentage</td><td className="td">{group.totalMaxMarks}</td><td className="td">—</td><td className="td">{group.totalMarks} · {group.percentage.toFixed(1)}% · {group.result}{group.division ? ` · ${group.division}` : ""}</td></tr>
                  </tbody>
                </table>
              </section>
            ))}
            {!consolidatedResults.isLoading && !consolidatedResults.isError && !consolidatedResults.data?.length && <div className="card text-center text-sm text-slate-500">No results have been declared yet.</div>}
          </>}
          {user?.role === "parent" && <>
            <div className="flex flex-wrap gap-4 text-sm"><span>Published exams: <strong>{publishedExams.length}</strong></span><span>Result records: <strong>{visibleResults.length}</strong></span></div>
            <ResultTable records={visibleResults} />
            <Pagination page={page} total={exams.data?.total || 0} limit={25} onChange={setPage} />
            {!exams.isLoading && !exams.isError && !visibleResults.length && <div className="card text-center text-sm text-slate-500">No published result records match your filters.</div>}
          </>}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Create exam">
        <form onSubmit={submitExam} className="space-y-3">
          {createExam.isError && <p role="alert" className="text-sm text-red-600">{createExam.error.response?.data?.error || "Could not create exam"}</p>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Exam name"><input className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g. Mid-term examination" required /></Field>
            <Field label="Term / session"><input className="input" value={form.term} onChange={(event) => setForm({ ...form, term: event.target.value })} placeholder="e.g. Term 1, 2026" /></Field>
            <Field label="Academic session (printed on admit card & marksheet)"><select className="input" value={form.session} onChange={(event) => setForm({ ...form, session: event.target.value })} required><option value="">Choose…</option><option value={NO_SESSION}>Don't include a session</option>{sessionOptions().map((session) => <option key={session} value={session}>{session}</option>)}</select></Field>
            <Field label="Class"><select className="input" value={form.class} onChange={(event) => setForm({ ...form, class: event.target.value, subjects: [{ ...form.subjects[0], subject: "" }] })} required><option value="">Select class</option>{classes.data?.map((schoolClass) => <option key={schoolClass._id} value={schoolClass._id}>{schoolClass.name} · Section {schoolClass.section || "A"}</option>)}</select></Field>
          </div>
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3"><h3 className="font-semibold">Subjects and schedule</h3>            <button type="button" className="btn-ghost" disabled={!form.class || form.subjects.length >= availableSubjects.length} onClick={() => setForm({ ...form, subjects: [...form.subjects, { subject: "", date: form.subjects[0]?.date || "", shift: "", time: "", endTime: "", maxMarks: "100", passMarks: "33" }] })}>Add subject</button></div>
            {!form.class && <p className="text-sm text-slate-500">Select a class to load its subjects.</p>}
            {form.class && !availableSubjects.length && <p className="text-sm text-amber-700">No subjects are assigned to this class yet.</p>}
            {form.subjects.map((subjectRow, index) => {
              const alreadySelected = new Set(form.subjects.filter((_, rowIndex) => rowIndex !== index).map((item) => item.subject));
              return <div key={index} className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 p-3 sm:grid-cols-2">
                <Field label="Subject"><select className="input" value={subjectRow.subject} onChange={(event) => setForm({ ...form, subjects: form.subjects.map((item, rowIndex) => rowIndex === index ? { ...item, subject: event.target.value } : item) })} required disabled={!form.class}><option value="">Select subject</option>{availableSubjects.filter((subject) => !alreadySelected.has(subject._id)).map((subject) => <option key={subject._id} value={subject._id}>{subject.name}{subject.code ? ` (${subject.code})` : ""}</option>)}</select></Field>
                <Field label="Exam date"><DateInput value={subjectRow.date} onChange={(date) => setForm((current) => ({ ...current, subjects: current.subjects.map((item, rowIndex) => rowIndex === index ? { ...item, date } : item) }))} /></Field>
                <Field label="Shift"><select className="input" value={subjectRow.shift} onChange={(event) => setForm((current) => ({ ...current, subjects: current.subjects.map((item, rowIndex) => rowIndex === index ? { ...item, shift: event.target.value } : item) }))}><option value="">Not set</option>{SHIFT_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
                <Field label="Start time"><TimeInput12 label="Start time" value={subjectRow.time} onChange={(time) => setForm((current) => ({ ...current, subjects: current.subjects.map((item, rowIndex) => rowIndex === index ? { ...item, time } : item) }))} /></Field>
                <Field label="End time"><TimeInput12 label="End time" value={subjectRow.endTime} onChange={(endTime) => setForm((current) => ({ ...current, subjects: current.subjects.map((item, rowIndex) => rowIndex === index ? { ...item, endTime } : item) }))} /></Field>
                <Field label="Full marks"><input className="input" type="number" min="0.01" max="10000" step="0.01" value={subjectRow.maxMarks} onChange={(event) => { const maxMarks = event.target.value; setForm({ ...form, subjects: form.subjects.map((item, rowIndex) => rowIndex === index ? { ...item, maxMarks, passMarks: Number(item.passMarks) > Number(maxMarks) ? String(Math.ceil(Number(maxMarks) * 0.33)) : item.passMarks } : item) }); }} required /></Field>
                <div className="flex items-end gap-3"><Field label="Passing marks"><input className="input" type="number" min="0" max={subjectRow.maxMarks} step="0.01" value={subjectRow.passMarks} onChange={(event) => setForm({ ...form, subjects: form.subjects.map((item, rowIndex) => rowIndex === index ? { ...item, passMarks: event.target.value } : item) })} required /></Field>{form.subjects.length > 1 && <button type="button" className="mb-1 text-sm text-red-600 hover:underline" onClick={() => setForm({ ...form, subjects: form.subjects.filter((_, rowIndex) => rowIndex !== index) })}>Remove</button>}</div>
              </div>;
            })}
          </div>
          {invalidTimeRow !== -1 && <p role="alert" className="text-sm text-red-600">The end time must be after the start time for subject row {invalidTimeRow + 1}.</p>}
          <p className="text-xs text-slate-500">The exam is created once for the selected class with one schedule and mark limit per subject. Marks are entered student by student across all subjects.</p>
          <p className="text-xs text-slate-500">New exams are drafts. Students only see results after the administrator declares them.</p>
          <div className="flex justify-end gap-2 pt-2"><button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button><button className="btn-primary justify-center" disabled={createExam.isPending || !availableSubjects.length || invalidTimeRow !== -1}>{createExam.isPending ? "Creating…" : "Create exam"}</button></div>
        </form>
      </Modal>
      <Modal open={studentModalOpen} onClose={() => setStudentModalOpen(false)} title={studentGroupMarks.data ? `Marks · ${studentGroupMarks.data.student.name}` : "Enter student marks"}>
        {studentGroupMarks.isLoading && <p className="text-sm text-slate-500">Loading student subjects…</p>}
        {studentGroupMarks.isError && <p role="alert" className="text-sm text-red-600">{studentGroupMarks.error.response?.data?.error || "Could not load student marks"}</p>}
        {studentGroupMarks.data && <form onSubmit={submitStudentMarks} className="space-y-3">
          <p className="text-sm text-slate-500">Registration no. {studentGroupMarks.data.student.admissionNo} · Roll {studentGroupMarks.data.student.rollNo || "—"}</p>
          {studentGroupMarks.data.subjects.map((subject, index) => {
            const entry = studentEntries[index] || subject;
            return <div key={subject.examId} className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 p-3 sm:grid-cols-[minmax(0,1fr)_8rem_9rem] sm:items-end">
              <div><p className="font-medium">{subject.name}</p><p className="text-xs text-slate-500">Full marks {subject.maxMarks} · Pass {subject.passMarks}{subject.date ? ` · ${formatDate(subject.date)}` : ""}</p></div>
              <Field label="Attendance"><select className="input" disabled={studentGroupMarks.data.status === "published"} value={entry.attendance} onChange={(event) => setStudentEntries((current) => current.map((item, rowIndex) => rowIndex === index ? { ...item, attendance: event.target.value, marks: event.target.value === "absent" ? "0" : item.attendance === "absent" ? "" : item.marks } : item))}><option value="present">Present</option><option value="absent">Absent</option></select></Field>
              <Field label={`Marks / ${subject.maxMarks}`}><input className="input" type="number" min="0" max={subject.maxMarks} step="0.01" required={entry.attendance !== "absent"} disabled={studentGroupMarks.data.status === "published" || entry.attendance === "absent"} value={entry.marks} onChange={(event) => setStudentEntries((current) => current.map((item, rowIndex) => rowIndex === index ? { ...item, marks: event.target.value } : item))} placeholder="Enter marks" /></Field>
            </div>;
          })}
          {saveStudentMarks.isError && <p role="alert" className="text-sm text-red-600">{saveStudentMarks.error.response?.data?.error || "Could not save marks"}</p>}
          {saveStudentMarks.isSuccess && <p role="status" className="text-sm text-green-700">Marks saved for every subject in this exam.</p>}
          <div className="flex justify-end gap-2 pt-2"><button type="button" className="btn-ghost" onClick={() => setStudentModalOpen(false)}>Close</button>{studentGroupMarks.data.status !== "published" && <button className="btn-primary justify-center" disabled={saveStudentMarks.isPending || studentEntries.length !== studentGroupMarks.data.subjects.length}>{saveStudentMarks.isPending ? "Saving…" : "Save all marks"}</button>}</div>
        </form>}
      </Modal>
    </div>
  );
}

function ResultTable({ exam, records }) {
  return (
    <div className="card p-0 overflow-x-auto">
      {exam && <div className="p-4"><h2 className="font-semibold">{exam.name} · {exam.subject?.name}</h2><p className="text-sm text-slate-500">{exam.class?.name} · Section {exam.class?.section || "A"} · {exam.term || "No term"}</p></div>}
      <table className="w-full">
        <thead className="bg-gray-50"><tr><th className="th">Student</th><th className="th">Roll No.</th><th className="th">Registration No.</th>{!exam && <><th className="th">Exam</th><th className="th">Subject</th><th className="th">Class</th><th className="th">Term</th></>}<th className="th">Marks</th><th className="th">Percentage</th></tr></thead>
        <tbody>{records.map((record, index) => {
          const currentExam = record.exam || exam;
          const entry = record.entry;
          const student = record.student || entry?.student;
          const maxMarks = record.maxMarks || currentExam?.maxMarks || entry?.maxMarks || 100;
          const isAbsent = entry?.attendance === "absent";
          const score = entry?.marks ?? 0;
          const ratio = record.percentage ?? (isAbsent ? 0 : percentage(score, maxMarks));
          return <tr key={`${currentExam?._id}-${student?._id}-${index}`} className="border-t border-gray-100">
            <td className="td">{student?.user?.name || "—"}</td><td className="td">{student?.rollNo || "—"}</td><td className="td font-mono text-xs">{student?.admissionNo || "—"}</td>
            {!exam && <><td className="td">{currentExam?.name}</td><td className="td">{currentExam?.subject?.name}</td><td className="td">{currentExam?.class?.name} · {currentExam?.class?.section || "A"}</td><td className="td">{currentExam?.term || "—"}</td></>}
            <td className="td">{isAbsent ? "Absent" : `${score} / ${maxMarks}`}</td><td className="td">{ratio.toFixed(1)}%</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
  );
}
