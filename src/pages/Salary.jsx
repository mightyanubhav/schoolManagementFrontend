import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import { PageHeader, Modal, Field } from "../components/ui";
import Pagination from "../components/Pagination";
import DateInput from "../components/DateInput";
import { useDebouncedSearch } from "../hooks/useDebouncedSearch";
import { useAuth } from "../context/AuthContext";
import { formatDate } from "../utils/date";

const now = new Date();

function todayIso() {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

function createBlank() {
  return {
    teacher: "",
    month: String(now.getMonth() + 1),
    year: String(now.getFullYear()),
    amount: "",
    paidAmount: "",
    status: "due",
    paidDate: "",
    remarks: "",
  };
}

const months = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const yearOptions = Array.from({ length: 6 }, (_, index) => now.getFullYear() + 1 - index);

function money(value) {
  return `₹${Number(value || 0).toLocaleString("en-IN")}`;
}

function StatusBadge({ status }) {
  const tone = status === "paid" ? "bg-green-100 text-green-700" : status === "partial" ? "bg-amber-100 text-amber-700" : "bg-red-100 text-red-700";
  return <span className={`rounded px-2 py-0.5 text-xs capitalize ${tone}`}>{status}</span>;
}

function StatCard({ label, value, hint, tone = "text-slate-900" }) {
  return (
    <div className="card">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1 text-xl font-semibold ${tone}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export default function Salary() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const isTeacher = user?.role === "teacher";
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(createBlank);
  const [search, setSearch] = useState("");
  const [monthFilter, setMonthFilter] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [downloadingId, setDownloadingId] = useState("");
  const debouncedSearch = useDebouncedSearch(search, () => setPage(1));

  const salaries = useQuery({
    queryKey: ["salaries", monthFilter, yearFilter, statusFilter, debouncedSearch, page],
    queryFn: async ({ signal }) => {
      const response = await api.get("/salaries", { params: {
        ...(monthFilter && { month: monthFilter }),
        ...(yearFilter && { year: yearFilter }),
        ...(statusFilter && { status: statusFilter }),
        ...(isAdmin && debouncedSearch && { q: debouncedSearch }),
        page,
        limit: 25,
      }, signal });
      return {
        items: response.data,
        total: Number(response.headers["x-total-count"] || 0),
        totalAmount: Number(response.headers["x-total-amount"] || 0),
        totalPaid: Number(response.headers["x-total-paid"] || 0),
      };
    },
  });
  const profile = useQuery({
    queryKey: ["salary-profile"],
    queryFn: () => api.get("/salaries/me").then((response) => response.data),
    enabled: isTeacher,
  });
  const teachers = useQuery({ queryKey: ["salary-teachers"], queryFn: () => api.get("/teachers", { params: { limit: 100 } }).then(r => r.data), enabled: isAdmin });

  const save = useMutation({
    mutationFn: (body) => editing ? api.put(`/salaries/${editing._id}`, body) : api.post("/salaries", body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["salaries"] });
      setOpen(false);
      setEditing(null);
      setForm(createBlank());
    },
  });
  const del = useMutation({
    mutationFn: (id) => api.delete(`/salaries/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["salaries"] }),
  });

  function openEdit(salary) {
    setEditing(salary);
    save.reset();
    setForm({
      teacher: salary.teacher?._id || "",
      month: String(salary.month),
      year: String(salary.year),
      amount: String(salary.amount),
      paidAmount: String(salary.paidAmount || 0),
      status: salary.status,
      paidDate: salary.paidDate ? String(salary.paidDate).slice(0, 10) : "",
      remarks: salary.remarks || "",
    });
    setOpen(true);
  }

  // Picking a teacher pre-fills the monthly salary saved on their profile.
  function chooseTeacher(teacherId) {
    const teacher = teachers.data?.find((item) => item._id === teacherId);
    setForm((current) => ({
      ...current,
      teacher: teacherId,
      amount: !current.amount && teacher?.salary ? String(teacher.salary) : current.amount,
    }));
  }

  function changeStatus(status) {
    setForm((current) => ({
      ...current,
      status,
      paidAmount: status === "paid" ? current.amount : status === "due" ? "0" : current.paidAmount,
      paidDate: status === "due" ? "" : current.paidDate || todayIso(),
    }));
  }

  function submit(event) {
    event.preventDefault();
    const paidAmount = form.status === "due" ? 0 : form.status === "paid" ? Number(form.amount) : Number(form.paidAmount || 0);
    save.mutate({
      ...form,
      amount: Number(form.amount),
      paidAmount,
      paidDate: form.status === "due" ? "" : form.paidDate,
      year: Number(form.year),
      month: Number(form.month),
    });
  }

  async function downloadSlip(salary) {
    setDownloadingId(salary._id);
    try {
      const response = await api.get(`/salaries/${salary._id}/slip`, { responseType: "blob" });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = `salary-slip-${salary.year}-${String(salary.month).padStart(2, "0")}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      window.alert("Could not download the salary slip. Please try again.");
    } finally {
      setDownloadingId("");
    }
  }

  const visible = salaries.data?.items || [];
  const total = salaries.data?.totalAmount || 0;
  const paid = salaries.data?.totalPaid || 0;
  const filtered = Boolean(monthFilter || yearFilter || statusFilter);
  const columnCount = 8;

  return (
    <div>
      <PageHeader
        title={isAdmin ? "Salary" : "My salary"}
        subtitle={isAdmin
          ? `Salary ${money(total)} · Paid ${money(paid)} · Due ${money(total - paid)}`
          : "Your monthly salary records, payments and downloadable salary slips."}
        actions={isAdmin && <button className="btn-primary" onClick={() => { setEditing(null); setForm(createBlank()); save.reset(); setOpen(true); }}>Add salary</button>}
      />

      {isTeacher && profile.isError && <div role="alert" className="card mb-4 text-sm text-red-600">{profile.error.response?.data?.error || "Could not load your salary profile"}</div>}
      {isTeacher && profile.data && (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Monthly salary" value={profile.data.monthlySalary != null ? money(profile.data.monthlySalary) : "Not set"} hint={`Employee ID ${profile.data.employeeId}${profile.data.joinDate ? ` · Joined ${formatDate(profile.data.joinDate)}` : ""}`} />
          <StatCard label="Total received" value={money(profile.data.totalPaid)} hint={`Across ${profile.data.records} month${profile.data.records === 1 ? "" : "s"}`} tone="text-green-700" />
          <StatCard label="Pending" value={money(profile.data.totalAmount - profile.data.totalPaid)} tone={profile.data.totalAmount - profile.data.totalPaid > 0 ? "text-red-600" : "text-slate-900"} />
          <StatCard label="Last payment" value={profile.data.lastPaid ? money(profile.data.lastPaid.paidAmount) : "—"} hint={profile.data.lastPaid ? `${months[profile.data.lastPaid.month - 1]} ${profile.data.lastPaid.year}${profile.data.lastPaid.paidDate ? ` · paid ${formatDate(profile.data.lastPaid.paidDate)}` : ""}` : "No payments yet"} />
        </div>
      )}

      <div className="card mb-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        {isAdmin && <div className="flex-1">
          <label className="label">Search</label>
          <input className="input w-full" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Teacher name or employee ID" />
        </div>}
        <div>
          <label className="label">Month</label>
          <select className="input" value={monthFilter} onChange={(e) => { setMonthFilter(e.target.value); setPage(1); }}>
            <option value="">All months</option>{months.map((month, i) => <option key={month} value={i + 1}>{month}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Year</label>
          <select className="input" value={yearFilter} onChange={(e) => { setYearFilter(e.target.value); setPage(1); }}>
            <option value="">All years</option>{yearOptions.map((year) => <option key={year} value={year}>{year}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Status</label>
          <select className="input" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
            <option value="">All statuses</option><option value="paid">Paid</option><option value="partial">Partial</option><option value="due">Due</option>
          </select>
        </div>
        {isTeacher && filtered && <p className="text-sm text-slate-500 sm:ml-auto sm:pb-2">Shown: {money(total)} · Paid {money(paid)} · Due {money(total - paid)}</p>}
      </div>

      <div className="card p-0 overflow-x-auto">
        <table className="w-full">
          <thead className="bg-gray-50"><tr>
            {isAdmin && <><th className="th">Teacher</th><th className="th">Employee</th></>}
            <th className="th">Month</th><th className="th">Amount</th><th className="th">Paid</th>{isTeacher && <th className="th">Balance</th>}<th className="th">Status</th><th className="th">Paid on</th>
            {isTeacher && <th className="th">Remarks</th>}
            <th className="th">Actions</th>
          </tr></thead>
          <tbody>
            {visible.map((salary) => (
              <tr key={salary._id} className="border-t border-gray-100">
                {isAdmin && <>
                  <td className="td">{salary.teacher?.user?.name || "—"}</td>
                  <td className="td font-mono text-xs">{salary.teacher?.employeeId || "—"}</td>
                </>}
                <td className="td whitespace-nowrap">{months[salary.month - 1]} {salary.year}</td>
                <td className="td">{money(salary.amount)}</td>
                <td className="td">{money(salary.paidAmount)}</td>
                {isTeacher && <td className="td">{money(salary.amount - salary.paidAmount)}</td>}
                <td className="td"><StatusBadge status={salary.status} /></td>
                <td className="td whitespace-nowrap">{salary.paidDate ? formatDate(salary.paidDate) : "—"}</td>
                {isTeacher && <td className="td">{salary.remarks || "—"}</td>}
                <td className="td whitespace-nowrap">
                  <button className="mr-3 text-brand-600 hover:underline disabled:opacity-50" disabled={downloadingId === salary._id} onClick={() => downloadSlip(salary)}>{downloadingId === salary._id ? "Downloading…" : "Slip"}</button>
                  {isAdmin && <>
                    <button className="mr-3 text-brand-600 hover:underline" onClick={() => openEdit(salary)}>Edit</button>
                    <button className="text-red-600 hover:underline" onClick={() => confirm("Delete this salary record?") && del.mutate(salary._id)}>Delete</button>
                  </>}
                </td>
              </tr>
            ))}
            {salaries.isLoading && <tr><td className="td text-center text-slate-500" colSpan={columnCount}>Loading salary records…</td></tr>}
            {salaries.isError && <tr><td role="alert" className="td text-center text-red-600" colSpan={columnCount}>{salaries.error.response?.data?.error || "Could not load salary records"}</td></tr>}
            {!salaries.isLoading && !salaries.isError && !visible.length && <tr><td className="td text-center text-slate-500" colSpan={columnCount}>{isTeacher && !filtered ? "No salary records have been added for you yet." : "No salary records found"}</td></tr>}
          </tbody>
        </table>
      </div>
      <Pagination page={page} total={salaries.data?.total || 0} limit={25} onChange={setPage} />

      {isAdmin && <Modal open={open} onClose={() => setOpen(false)} title={editing ? "Edit salary" : "Add salary"}>
        <form onSubmit={submit} className="space-y-3">
          {save.isError && <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{save.error.response?.data?.error || "Could not save salary"}</div>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Teacher"><select className="input" value={form.teacher} onChange={(e) => chooseTeacher(e.target.value)} required><option value="">Select teacher</option>{teachers.data?.map((teacher) => <option key={teacher._id} value={teacher._id}>{teacher.user?.name} ({teacher.employeeId})</option>)}</select></Field>
            <Field label="Month"><select className="input" value={form.month} onChange={(e) => setForm({ ...form, month: e.target.value })} required>{months.map((month, i) => <option key={month} value={i + 1}>{month}</option>)}</select></Field>
            <Field label="Year"><input className="input" type="number" min="2000" max="2100" value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value })} required /></Field>
            <Field label="Salary amount"><div className="relative"><span className="absolute left-3 top-2.5 text-slate-400">₹</span><input className="input w-full pl-8" type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value, paidAmount: form.status === "paid" ? e.target.value : form.paidAmount })} required /></div></Field>
            <Field label="Payment status"><select className="input" value={form.status} onChange={(e) => changeStatus(e.target.value)} required><option value="paid">Paid</option><option value="partial">Partial</option><option value="due">Due</option></select></Field>
            {form.status === "partial" && <Field label="Paid amount"><div className="relative"><span className="absolute left-3 top-2.5 text-slate-400">₹</span><input className="input w-full pl-8" type="number" min="0" max={form.amount || undefined} step="0.01" value={form.paidAmount} onChange={(e) => setForm({ ...form, paidAmount: e.target.value })} required /></div></Field>}
            {form.status !== "due" && <Field label="Paid on"><DateInput value={form.paidDate} onChange={(paidDate) => setForm((current) => ({ ...current, paidDate }))} /></Field>}
          </div>
          <Field label="Remarks"><textarea className="input min-h-20" value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn-primary justify-center" disabled={save.isPending}>{save.isPending ? "Saving…" : editing ? "Save salary" : "Create salary"}</button>
          </div>
        </form>
      </Modal>}
    </div>
  );
}
