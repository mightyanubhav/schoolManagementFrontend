import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import { Field, PageHeader } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import Pagination from "../components/Pagination";
import { useDebouncedSearch } from "../hooks/useDebouncedSearch";
import DateInput from "../components/DateInput";
import { formatDate, toDateInput } from "../utils/date";

const feeFields = [
  ["admissionFee", "Admission Fee"],
  ["securityDeposit", "Security Deposit"],
  ["registrationFee", "Registration Fee"],
  ["examinationFee", "Examination Fee"],
  ["computerEducationFee", "Computer Education Fee"],
  ["tieBelt", "Tie + Belt"],
  ["idCard", "ID Card"],
  ["schoolDiary", "School Diary"],
  ["classPicnic", "Class Picnic"],
  ["schoolTrip", "School Trip"],
  ["lateFee", "Late Fee"],
  ["shoesSocks", "Shoes + Socks"],
  ["books", "Books"],
  ["dressFee", "Dress Fee"],
  ["previousDues", "Previous Dues"],
  ["schoolFee", "School Fee (Monthly)"],
];
const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const emptyStructure = Object.fromEntries(feeFields.map(([key]) => [key, ""]));
const currentDate = new Date();
const currentAcademicYear = currentDate.getMonth() >= 3 ? currentDate.getFullYear() : currentDate.getFullYear() - 1;
const academicMonths = Array.from({ length: 12 }, (_, index) => {
  const month = (index + 3) % 12 + 1;
  return { month, year: currentAcademicYear + (month < 4 ? 1 : 0) };
});

const miscCategories = [
  ["uniform", "Uniform"], ["tie", "Tie"], ["belt", "Belt"], ["idCard", "ID Card"], ["schoolDiary", "School Diary"],
  ["books", "Books"], ["stationery", "Stationery"], ["shoes", "Shoes / Socks"],
  ["trip", "Trip / Picnic"], ["event", "Event / Function"], ["exam", "Exam / Board"], ["transport", "Transport"],
  ["fine", "Fine / Penalty"], ["other", "Other"],
];

function todayInput() {
  const date = new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

function emptyMiscForm() {
  return { category: "uniform", title: "", quantity: "1", unitPrice: "", chargedOn: todayInput(), dueDate: "", remarks: "", collectNow: "" };
}

function paymentTypeLabel(type) {
  if (type === "monthly") return "Monthly Fee";
  if (type === "misc") return "Miscellaneous";
  if (type === "advance") return "Advance Deposit";
  return "Other / One-Time Fee";
}

function money(value) {
  return `₹${Number(value || 0).toLocaleString("en-IN")}`;
}

function periodBefore(year, month, start) {
  return Boolean(start) && (year - start.year) * 12 + (month - start.month) < 0;
}

function monthInput(period) {
  return period ? `${period.year}-${String(period.month).padStart(2, "0")}` : "";
}

function statusFor(total, paid) {
  if (paid >= total) return "Paid";
  if (paid > 0) return "Partial";
  return "Due";
}

export default function Fees() {
  const { user } = useAuth();
  if (user?.role === "admin") return <AdminFees />;
  if (user?.role === "student") return <StudentFees />;
  if (user?.role === "parent") return <ParentFees />;

  const [page, setPage] = useState(1);
  const fees = useQuery({
    queryKey: ["fees", page],
    queryFn: async () => {
      const response = await api.get("/fees", { params: { page, limit: 25 } });
      return {
        items: response.data,
        total: Number(response.headers["x-total-count"] || 0),
        totalAmount: Number(response.headers["x-total-amount"] || 0),
        pending: Number(response.headers["x-total-pending"] || 0),
      };
    },
  });
  const total = fees.data?.totalAmount || 0;
  const paid = Math.max(0, total - (fees.data?.pending || 0));

  return (
    <div>
      <PageHeader title="Fees" subtitle={`Paid ${money(paid)} of ${money(total)}`} />
      {fees.isLoading && <div className="card mb-4 text-sm text-slate-500">Loading fee records…</div>}
      {fees.isError && <p role="alert" className="mb-4 text-sm text-red-600">{fees.error.response?.data?.error || "Could not load fee records"}</p>}
      <div className="card p-0 overflow-x-auto">
        <table className="w-full">
          <thead className="bg-gray-50"><tr><th className="th">Student</th><th className="th">Title</th><th className="th">Amount</th><th className="th">Status</th><th className="th">Due</th></tr></thead>
          <tbody>
            {fees.data?.items?.map((fee) => (
              <tr key={fee._id} className="border-t border-gray-100">
                <td className="td">{fee.student?.user?.name}</td><td className="td">{fee.title}</td><td className="td">{money(fee.amount)}</td>
                <td className="td"><span className={`rounded px-2 py-0.5 text-xs ${fee.status === "paid" ? "bg-green-100 text-green-700" : fee.status === "partial" ? "bg-amber-100 text-amber-700" : "bg-red-100 text-red-700"}`}>{fee.status}</span></td>
                <td className="td">{formatDate(fee.dueDate)}</td>
              </tr>
            ))}
            {!fees.isLoading && !fees.isError && !fees.data?.items?.length && <tr><td className="td text-center text-slate-500" colSpan="5">No fees found</td></tr>}
          </tbody>
        </table>
      </div>
      <Pagination page={page} total={fees.data?.total || 0} limit={25} onChange={setPage} />
    </div>
  );
}

function ParentFees() {
  const fees = useQuery({
    queryKey: ["parent-fees"],
    queryFn: () => api.get("/fees/parent").then((response) => response.data),
  });
  const currentMonthLabel = fees.data
    ? `${monthNames[fees.data.month - 1]} ${fees.data.year}`
    : `${monthNames[currentDate.getMonth()]} ${currentDate.getFullYear()}`;

  return (
    <div>
      <PageHeader title="Children's Fees" subtitle={`Monthly charges and unpaid balances through ${currentMonthLabel}`} />
      {fees.isLoading && <div className="card text-sm text-slate-500">Loading fee information…</div>}
      {fees.isError && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{fees.error.response?.data?.error || "Could not load fee information"}</div>}
      {fees.data && !fees.data.children.length && <div className="card text-sm text-slate-500">No students are linked to your parent account.</div>}
      <div className="space-y-4">
        {fees.data?.children.map(({ student, currentMonth, dueTillCurrentMonth, advanceBalance, legacyFees }) => (
          <section key={student._id} className="card">
            <div className="mb-4">
              <h2 className="font-semibold text-slate-900">{student.user?.name || "Student"}</h2>
              <p className="text-sm text-slate-500">
                Class {student.class?.name || "—"} · Section {student.class?.section || "A"} · Roll {student.rollNo || "—"}
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-100 p-3">
                <span className="block text-sm text-slate-500">{currentMonthLabel} fee</span>
                <strong className="mt-1 block text-xl">{money(currentMonth.totalFee)}</strong>
              </div>
              <div className="rounded-xl border border-slate-100 p-3">
                <span className="block text-sm text-slate-500">Paid this month</span>
                <strong className="mt-1 block text-xl text-green-700">{money(currentMonth.paidAmount)}</strong>
              </div>
              <div className="rounded-xl border border-amber-100 bg-amber-50 p-3">
                <span className="block text-sm text-amber-700">Due this month</span>
                <strong className="mt-1 block text-xl text-amber-900">{money(currentMonth.dueAmount)}</strong>
              </div>
            </div>
            <div className="mt-3 rounded-xl bg-slate-50 p-3">
              <span className="block text-sm text-slate-500">Pending through {currentMonthLabel}</span>
              <strong className="mt-1 block text-xl text-slate-900">{money(dueTillCurrentMonth)}</strong>
              <span className="mt-1 block text-xs text-slate-500">Includes one-time, miscellaneous, and monthly fees through this month; future monthly fees are excluded.</span>
            </div>
            {advanceBalance > 0 && <div className="mt-3 rounded-xl border border-green-100 bg-green-50 p-3">
              <span className="block text-sm text-green-700">Advance balance</span>
              <strong className="mt-1 block text-xl text-green-800">{money(advanceBalance)}</strong>
              <span className="mt-1 block text-xs text-green-700">Paid in advance; the school applies it to upcoming fees.</span>
            </div>}
            {legacyFees.length > 0 && (
              <div className="mt-4 overflow-x-auto">
                <h3 className="mb-2 font-semibold">Earlier fee records</h3>
                <table className="w-full">
                  <thead className="bg-gray-50"><tr><th className="th">Fee</th><th className="th">Amount</th><th className="th">Status</th><th className="th">Due date</th></tr></thead>
                  <tbody>{legacyFees.map((fee) => (
                    <tr key={fee._id} className="border-t border-gray-100">
                      <td className="td">{fee.title}</td>
                      <td className="td">{money(fee.amount)}</td>
                      <td className="td capitalize">{fee.status}</td>
                      <td className="td">{formatDate(fee.dueDate)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}

function StudentFees() {
  const [page, setPage] = useState(1);
  const [section, setSection] = useState("one-time");
  const fees = useQuery({
    queryKey: ["my-fees", page],
    queryFn: async () => {
      const response = await api.get("/fees/me", { params: { page, limit: 25 } });
      return {
        ...response.data,
        paymentPage: { total: Number(response.headers["x-total-count"] || 0) },
      };
    },
  });
  const data = fees.data;
  const monthlyRecords = data?.monthlyDues?.filter((item) => item.state !== "upcoming") || [];
  // Server totals cover fees up to the current month only (no upcoming months).
  const totalFees = data?.totals?.total || 0;
  const totalPaid = data?.totals?.paid || 0;
  const dueNow = data?.totals?.due || 0;
  const currentMonthLabel = `${monthNames[currentDate.getMonth()]} ${currentDate.getFullYear()}`;

  return (
    <div>
      <PageHeader
        title="My Fees"
        subtitle={data ? `${data.student.user?.name} · Class ${data.student.class?.name || "—"} · Section ${data.student.class?.section || "A"} · Roll ${data.student.rollNo || "—"}` : "Your fee summary, dues, and payment history"}
      />
      {fees.isLoading && <div className="card text-sm text-slate-500">Loading fee information…</div>}
      {fees.isError && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{fees.error.response?.data?.error || "Could not load your fee information"}</div>}
      {data && <>
        <section className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label="Fee totals">
          <div className="card"><span className="block text-sm text-slate-500">Fees till {currentMonthLabel}</span><strong className="mt-1 block text-xl">{money(totalFees)}</strong><span className="mt-1 block text-xs text-slate-500">One-time + monthly + miscellaneous</span></div>
          <div className="card"><span className="block text-sm text-slate-500">Total paid</span><strong className="mt-1 block text-xl text-green-700">{money(totalPaid)}</strong></div>
          <div className="card"><span className="block text-sm text-amber-700">Due till {currentMonthLabel}</span><strong className="mt-1 block text-xl text-amber-900">{money(dueNow)}</strong><span className="mt-1 block text-xs text-slate-500">Upcoming months are not included</span></div>
        </section>
        {data.advanceBalance > 0 && <div className="card mb-4 border-green-100 bg-green-50"><span className="block text-sm text-green-700">Advance balance</span><strong className="mt-1 block text-xl text-green-800">{money(data.advanceBalance)}</strong><span className="mt-1 block text-xs text-green-700">Paid in advance; the school applies it to upcoming fees.</span></div>}
        <div className="mb-4 flex flex-wrap gap-2 border-b border-slate-200 pb-3" role="tablist" aria-label="Fee sections">
          {[["one-time", "One-time fee"], ["monthly", "Monthly fee"], ["misc", "Miscellaneous"], ["history", "Payment history"]].map(([value, label]) => (
            <button key={value} type="button" role="tab" aria-selected={section === value} className={section === value ? "btn-primary" : "btn-ghost"} onClick={() => setSection(value)}>{label}</button>
          ))}
        </div>

        {section === "one-time" && <section role="tabpanel" className="space-y-4">
          {data.structure && <div className="card">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
              <div><h2 className="text-lg font-semibold">One-time fees</h2><p className="text-xs text-slate-500">One-time charges and any opening dues on your account.</p></div>
              <span className="text-sm font-semibold">Total {money(data.structure.oneTimeTotal)} · Paid {money(data.structure.oneTimePaid)} · Due {money(data.structure.oneTimeDue)}</span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {data.structure.items.map((item) => <div key={item.name} className="flex justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm"><span>{item.name}</span><strong>{money(item.amount)}</strong></div>)}
              {!data.structure.items.length && <p className="text-sm text-slate-500">No one-time fees are configured.</p>}
            </div>
          </div>}
          {data.legacyFees.length > 0 && <section className="card p-0 overflow-x-auto">
            <div className="p-4"><h3 className="font-semibold">Other fee records</h3><p className="text-xs text-slate-500">Earlier fee records, including any unpaid balance.</p></div>
            <table className="w-full"><thead className="bg-gray-50"><tr><th className="th">Fee</th><th className="th">Amount</th><th className="th">Status</th><th className="th">Due date</th></tr></thead>
              <tbody>{data.legacyFees.map((fee) => <tr key={fee._id} className="border-t border-gray-100"><td className="td">{fee.label}</td><td className="td">{money(fee.amount)}</td><td className="td capitalize">{fee.status}</td><td className="td">{formatDate(fee.dueDate)}</td></tr>)}</tbody>
            </table>
          </section>}
          {!data.structure && !data.legacyFees.length && <div className="card text-sm text-slate-500">No one-time fee records are available.</div>}
        </section>}

        {section === "monthly" && <section role="tabpanel" className="card p-0 overflow-x-auto">
          <div className="p-4"><h2 className="font-semibold">Monthly fee · Academic year {data.academicYear}–{data.academicYear + 1}</h2><p className="text-xs text-slate-500">Paid and due months for this academic year.</p></div>
          <table className="w-full">
            <thead className="bg-gray-50"><tr><th className="th">Month</th><th className="th">Monthly fee</th><th className="th">Paid</th><th className="th">Due</th><th className="th">Status</th></tr></thead>
            <tbody>{monthlyRecords.map((item) => <tr key={`${item.year}-${item.month}`} className="border-t border-gray-100"><td className="td">{monthNames[item.month - 1]} {item.year}</td><td className="td">{money(item.totalFee)}</td><td className="td">{money(item.paidAmount)}</td><td className="td">{money(item.dueAmount)}</td><td className="td"><span className={`rounded px-2 py-0.5 text-xs capitalize ${item.state === "paid" ? "bg-green-100 text-green-700" : item.state === "overdue" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}`}>{item.state === "overdue" ? "Due" : item.state}</span></td></tr>)}
              {!monthlyRecords.length && <tr><td className="td text-center text-slate-500" colSpan="5">No paid or due monthly fees for this academic year.</td></tr>}
            </tbody>
          </table>
        </section>}

        {section === "misc" && <section role="tabpanel" className="card p-0 overflow-x-auto">
          <div className="flex flex-wrap items-end justify-between gap-2 p-4">
            <div><h2 className="font-semibold">Miscellaneous charges</h2><p className="text-xs text-slate-500">Items and charges added during the session, such as uniform or books.</p></div>
            <span className="text-sm font-semibold">Total {money(data.miscSummary?.total)} · Paid {money(data.miscSummary?.paid)} · Due {money(data.miscSummary?.due)}</span>
          </div>
          <table className="w-full">
            <thead className="bg-gray-50"><tr><th className="th">Date</th><th className="th">Item</th><th className="th">Category</th><th className="th">Amount</th><th className="th">Paid</th><th className="th">Due</th><th className="th">Status</th></tr></thead>
            <tbody>{(data.miscFees || []).map((fee) => <tr key={fee._id} className="border-t border-gray-100"><td className="td">{formatDate(fee.chargedOn)}</td><td className="td">{fee.title}{fee.quantity > 1 ? ` × ${fee.quantity}` : ""}</td><td className="td">{fee.categoryLabel}</td><td className="td">{money(fee.amount)}</td><td className="td">{money(fee.paidAmount)}</td><td className="td">{money(fee.dueAmount)}</td><td className="td">{statusFor(fee.amount, fee.paidAmount)}</td></tr>)}
              {!data.miscFees?.length && <tr><td className="td text-center text-slate-500" colSpan="7">No miscellaneous charges have been added.</td></tr>}
            </tbody>
          </table>
        </section>}

        {section === "history" && <section role="tabpanel" className="card p-0 overflow-x-auto">
          <div className="p-4"><h2 className="font-semibold">Payment history</h2></div>
          <table className="w-full">
            <thead className="bg-gray-50"><tr><th className="th">Date</th><th className="th">Type</th><th className="th">Month</th><th className="th">Total</th><th className="th">Paid</th><th className="th">Remaining</th><th className="th">Receipt</th></tr></thead>
            <tbody>{data.payments.map((payment) => <tr key={payment._id} className="border-t border-gray-100"><td className="td">{formatDate(payment.paidAt)}</td><td className="td">{payment.type === "monthly" ? "Monthly fee" : payment.type === "misc" ? `Misc · ${payment.items?.[0]?.name || ""}` : payment.type === "advance" ? `Advance deposit · ${money(payment.advanceAdded)}` : "One-time fee"}</td><td className="td">{payment.month ? `${monthNames[payment.month - 1]} ${payment.year}` : "—"}</td><td className="td">{money(payment.totalFee)}</td><td className="td">{money(payment.paidAmount)}</td><td className="td">{money(payment.dueAmount)}</td><td className="td font-mono text-xs">{payment.receiptNo}</td></tr>)}
              {!data.payments.length && <tr><td className="td text-center text-slate-500" colSpan="7">No payments have been recorded yet.</td></tr>}
            </tbody>
          </table>
        </section>}
        {section === "history" && <Pagination page={page} total={data.paymentPage.total} limit={25} onChange={setPage} />}
      </>}
    </div>
  );
}

function AdminFees() {
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState(() => {
    const requested = searchParams.get("tab");
    return ["payment", "structure", "misc", "history", "report"].includes(requested) ? requested : "payment";
  });
  const [studentSearch, setStudentSearch] = useState("");
  const [studentPage, setStudentPage] = useState(1);
  const [studentId, setStudentId] = useState("");
  const [paymentPage, setPaymentPage] = useState(1);
  const [structureForm, setStructureForm] = useState(emptyStructure);
  const [billingStartInput, setBillingStartInput] = useState("");
  const [useAdvance, setUseAdvance] = useState(true);
  const [paymentType, setPaymentType] = useState("one-time");
  const [amount, setAmount] = useState("");
  const [month, setMonth] = useState(`${currentDate.getMonth() + 1}`);
  const [year, setYear] = useState(`${currentDate.getMonth() >= 3 ? currentDate.getFullYear() : currentDate.getFullYear() - 1}`);
  const [remarks, setRemarks] = useState("");
  const [miscFeeId, setMiscFeeId] = useState("");
  const [receipt, setReceipt] = useState(null);
  const [reportMonth, setReportMonth] = useState("");
  const [reportYear, setReportYear] = useState(`${currentAcademicYear}`);
  const [reportSearch, setReportSearch] = useState("");
  const [reportPage, setReportPage] = useState(1);
  const debouncedStudentSearch = useDebouncedSearch(studentSearch, () => setStudentPage(1));
  const debouncedReportSearch = useDebouncedSearch(reportSearch, () => setReportPage(1));

  const students = useQuery({
    queryKey: ["fee-students", debouncedStudentSearch, studentPage],
    queryFn: async ({ signal }) => {
      const response = await api.get("/fees/students", { params: {
        ...(debouncedStudentSearch && { q: debouncedStudentSearch }),
        page: studentPage,
        limit: 25,
      }, signal });
      return { items: response.data, total: Number(response.headers["x-total-count"] || 0) };
    },
  });
  const management = useQuery({
    queryKey: ["fee-management", studentId, paymentPage],
    queryFn: async () => {
      const response = await api.get(`/fees/management/${studentId}`, { params: { page: paymentPage, limit: 25 } });
      return {
        ...response.data,
        paymentPage: { total: Number(response.headers["x-total-count"] || 0) },
      };
    },
    enabled: !!studentId,
  });
  const report = useQuery({
    queryKey: ["fee-report", reportMonth, reportYear, debouncedReportSearch, reportPage],
    queryFn: async ({ signal }) => {
      const response = await api.get("/fees/report", { params: {
      year: reportYear,
      ...(reportMonth && { month: reportMonth }),
      ...(debouncedReportSearch && { q: debouncedReportSearch }),
      page: reportPage,
      limit: 25,
      }, signal });
      return {
        ...response.data,
        pageTotal: Number(response.headers["x-total-count"] || 0),
      };
    },
    enabled: tab === "report",
  });

  useEffect(() => {
    if (management.data) {
      const current = management.data.structure || {};
      setStructureForm(Object.fromEntries(feeFields.map(([key]) => {
        const value = key === "schoolFee" ? (current.schoolFee || current.monthlyFee || 0) : current[key];
        return [key, value == null ? "" : String(value)];
      })));
      setBillingStartInput(monthInput(management.data.billingStart) || monthInput({ year: currentDate.getFullYear(), month: currentDate.getMonth() + 1 }));
    }
  }, [management.data]);

  const saveStructure = useMutation({
    mutationFn: (body) => api.put(`/fees/structure/${studentId}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fee-management", studentId] }),
  });
  const savePayment = useMutation({
    mutationFn: (body) => api.post("/fees/payments", body),
    onSuccess: ({ data }) => {
      setReceipt({ payment: data, student: management.data.student });
      setAmount("");
      setRemarks("");
      qc.invalidateQueries({ queryKey: ["fee-management", studentId] });
      qc.invalidateQueries({ queryKey: ["fee-report"] });
    },
  });

  const selectedStudent = management.data?.student;
  const oneTimeTotal = management.data?.oneTimeTotal || 0;
  const oneTimePaid = management.data?.paymentSummary?.oneTimePaid || 0;
  const monthlyFee = management.data?.structure?.schoolFee || management.data?.structure?.monthlyFee || 0;
  const monthlyPaid = management.data?.paymentSummary?.monthlyByPeriod
    ?.find((payment) => payment.month === Number(month) && payment.year === Number(year))?.paidAmount || 0;
  const paymentHistory = management.data?.payments || [];
  const monthlyHistoryTotal = monthlyFee * (management.data?.paymentSummary?.monthlyPeriodCount || 0);
  const monthlyHistoryPaid = management.data?.paymentSummary?.monthlyPaid || 0;
  const monthlyPaidByPeriod = new Map((management.data?.paymentSummary?.monthlyByPeriod || [])
    .map((payment) => [`${payment.month}-${payment.year}`, payment.paidAmount]));
  const miscFees = management.data?.miscFees || [];
  const miscTotals = management.data?.miscSummary || { total: 0, paid: 0, due: 0 };
  const selectedMiscFee = miscFees.find((fee) => fee._id === miscFeeId);
  const due = paymentType === "one-time"
    ? Math.max(0, oneTimeTotal - oneTimePaid)
    : paymentType === "misc"
      ? selectedMiscFee?.dueAmount || 0
      : Math.max(0, monthlyFee - monthlyPaid);
  const paymentTotal = paymentType === "one-time" ? oneTimeTotal : paymentType === "misc" ? selectedMiscFee?.amount || 0 : monthlyFee;
  const paymentPreviouslyPaid = paymentType === "one-time" ? oneTimePaid : paymentType === "misc" ? selectedMiscFee?.paidAmount || 0 : monthlyPaid;
  const billingStart = management.data?.billingStart || null;
  const advanceBalance = management.data?.advanceBalance || 0;
  const selectedMonthNotBilled = paymentType === "monthly" && periodBefore(Number(year), Number(month), billingStart);
  const canCollect = paymentType === "advance"
    ? true
    : paymentType === "misc" ? Boolean(selectedMiscFee) : Boolean(management.data?.structure) && !selectedMonthNotBilled;
  // How this payment will be split (mirrors the server): advance first, then cash; extra cash is saved as advance.
  const cashEntered = Math.max(0, Number(amount) || 0);
  const advanceToUse = paymentType !== "advance" && useAdvance ? Math.min(advanceBalance, due) : 0;
  const cashToFee = paymentType === "advance" ? 0 : Math.min(cashEntered, Math.max(0, due - advanceToUse));
  const cashToAdvance = Math.round((cashEntered - cashToFee) * 100) / 100;
  const creditedNow = advanceToUse + cashToFee;
  const canSubmit = canCollect && (paymentType === "advance" ? cashEntered > 0 : due > 0 && creditedNow > 0);

  function collectMiscFee(fee) {
    setTab("payment");
    setPaymentType("misc");
    setMiscFeeId(fee._id);
    setAmount(String(fee.dueAmount));
    savePayment.reset();
  }
  const reportRows = report.data?.rows || [];

  const reportSummary = useMemo(() => report.data?.totals || { totalFee: 0, paidAmount: 0, dueAmount: 0 }, [report.data]);
  const reportThroughCurrentMonth = Number(reportYear) === currentAcademicYear && !reportMonth;

  function changeStudent(value) {
    setStudentId(value);
    setPaymentPage(1);
    setReceipt(null);
    setMiscFeeId("");
    savePayment.reset();
    saveStructure.reset();
  }

  function saveFeeStructure(event) {
    event.preventDefault();
    const values = Object.fromEntries(feeFields.map(([key]) => [key, Number(structureForm[key] || 0)]));
    values.monthlyFee = values.schoolFee;
    if (billingStartInput) values.billingStart = billingStartInput;
    saveStructure.mutate(values);
  }

  const oneTimeStructureTotal = feeFields.filter(([key]) => key !== "schoolFee")
    .reduce((sum, [key]) => sum + Number(structureForm[key] || 0), 0);
  const admissionStructureTotal = oneTimeStructureTotal + Number(structureForm.schoolFee || 0);

  function calculatePayment(event) {
    event.preventDefault();
    if (!studentId || !canSubmit) return;
    savePayment.mutate({
      student: studentId,
      type: paymentType,
      ...(paymentType === "monthly" && { month: Number(month), year: Number(year) }),
      ...(paymentType === "misc" && { miscFee: miscFeeId }),
      paidAmount: cashEntered,
      useAdvance: paymentType !== "advance" && useAdvance && advanceBalance > 0,
      remarks,
    });
  }

  const allMonthsForAcademicYear = (academicYear) => Array.from({ length: 12 }, (_, index) => {
    const monthNumber = (index + 3) % 12 + 1;
    return { month: monthNumber, year: Number(academicYear) + (monthNumber < 4 ? 1 : 0) };
  });

  return (
    <div>
      <style>{`@media print { body * { visibility: hidden !important; } .fee-receipt, .fee-receipt * { visibility: visible !important; } .fee-receipt { position: absolute; inset: 0 auto auto 0; width: 100%; } .fee-receipt-actions { display: none !important; } }`}</style>
      <PageHeader title="Fee Payment" subtitle="Manage fee structures, receive payments, and view payment reports" />
      <div className="mb-4 flex flex-wrap gap-2">
        {[["payment", "Collect payment"], ["structure", "Fee structure"], ["misc", "Miscellaneous fees"], ["history", "Payment history"], ["report", "Payment report"]].map(([value, label]) => (
          <button key={value} type="button" className={tab === value ? "btn-primary" : "btn-ghost"} onClick={() => setTab(value)}>{label}</button>
        ))}
      </div>

      {tab !== "report" && (
        <div className="card mb-4 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(12rem,1fr)_minmax(16rem,2fr)]">
          <Field label="Search student"><input className="input w-full" maxLength={100} value={studentSearch} onChange={(event) => setStudentSearch(event.target.value)} placeholder="Name, student ID, or roll number" /></Field>
          <Field label="Select student"><select className="input w-full" value={studentId} onChange={(event) => changeStudent(event.target.value)}><option value="">Select a student</option>{students.data?.items?.map((student) => <option key={student._id} value={student._id}>{student.user?.name} · Roll {student.rollNo || "—"} · ID {student.admissionNo}</option>)}</select></Field>
        </div>
      )}
      {tab !== "report" && <Pagination page={studentPage} total={students.data?.total || 0} limit={25} onChange={setStudentPage} />}

      {tab !== "report" && students.isLoading && <div className="card text-sm text-slate-500">Loading students…</div>}
      {tab !== "report" && students.isError && <p role="alert" className="text-sm text-red-600">{students.error.response?.data?.error || "Could not load students"}</p>}
      {tab !== "report" && !studentId && <div className="card text-sm text-slate-500">Search and select a student to manage their fee structure and payments.</div>}
      {management.isLoading && studentId && <div className="card text-sm text-slate-500">Loading student fee details…</div>}
      {management.isError && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{management.error.response?.data?.error || "Could not load student fee details"}</div>}

      {tab === "structure" && studentId && management.data && (
        <form className="card" onSubmit={saveFeeStructure}>
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="text-lg font-semibold">Fee account · {selectedStudent.user?.name}</h2><p className="text-sm text-slate-500">Set this student’s fee heads, recurring tuition, and any opening balance carried forward.</p></div>
            <div className="rounded-xl bg-slate-50 px-4 py-2 text-right"><span className="block text-xs text-slate-500">Current one-time balance</span><strong className="text-lg">{money(Math.max(0, oneTimeTotal - oneTimePaid))}</strong></div>
          </div>
          <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-100 p-3"><span className="block text-xs text-slate-500">One-time charges</span><strong>{money(oneTimeStructureTotal)}</strong></div>
            <div className="rounded-xl border border-slate-200 bg-brand-50 p-3"><span className="block text-xs text-slate-500">Total at admission (one-time + 1st month)</span><strong>{money(admissionStructureTotal)}</strong></div>
            <div className="rounded-xl border border-slate-100 p-3"><span className="block text-xs text-slate-500">Collected</span><strong className="text-green-700">{money(oneTimePaid)}</strong></div>
            <div className="rounded-xl border border-slate-100 p-3"><span className="block text-xs text-slate-500">School fee per month</span><strong>{money(structureForm.schoolFee)}</strong></div>
          </div>
          <h3 className="mb-3 font-semibold">One-time fee heads and opening dues</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {feeFields.filter(([key]) => key !== "schoolFee").map(([key, label]) => (
              <Field key={key} label={label}>
                <div className="relative"><span className="absolute left-3 top-2.5 text-slate-400">₹</span><input className="input w-full pl-8" type="number" min="0" step="0.01" value={structureForm[key]} onChange={(event) => setStructureForm({ ...structureForm, [key]: event.target.value })} /></div>
              </Field>
            ))}
          </div>
          <div className="mt-5 max-w-sm"><Field label="School fee (due every month)"><div className="relative"><span className="absolute left-3 top-2.5 text-slate-400">₹</span><input className="input w-full pl-8" type="number" min="0" step="0.01" value={structureForm.schoolFee} onChange={(event) => setStructureForm({ ...structureForm, schoolFee: event.target.value })} /></div></Field><p className="mt-1 text-xs text-slate-500">This amount is charged each month after the one-time fee heads.</p></div>
          <div className="mt-4 max-w-sm"><Field label="Monthly fee charged from"><input className="input w-full" type="month" value={billingStartInput} onChange={(event) => setBillingStartInput(event.target.value)} /></Field><p className="mt-1 text-xs text-slate-500">Months before this are not shown as due. Enter any unpaid amount from before this month in “Previous Dues”.</p></div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="font-semibold">One-time charges: {money(oneTimeStructureTotal)} · Total with first month's school fee: {money(admissionStructureTotal)} <span className="ml-3 text-sm font-normal text-slate-500">Balance after saved payments: {money(Math.max(0, oneTimeStructureTotal - oneTimePaid))}</span></p>
            <button className="btn-primary justify-center" disabled={saveStructure.isPending}>{saveStructure.isPending ? "Saving…" : "Save fee structure"}</button>
          </div>
          {saveStructure.isError && <p role="alert" className="mt-3 text-sm text-red-600">{saveStructure.error.response?.data?.error || "Could not save fee structure"}</p>}
          {saveStructure.isSuccess && <p className="mt-3 text-sm text-green-700">Fee structure saved.</p>}
        </form>
      )}

      {tab === "misc" && studentId && management.data && (
        <MiscFeesPanel
          student={selectedStudent}
          miscFees={miscFees}
          summary={miscTotals}
          onCollect={collectMiscFee}
          onReceipt={(payment) => setReceipt({ payment, student: selectedStudent })}
        />
      )}
      {tab === "misc" && receipt && <Receipt payment={receipt.payment} student={receipt.student} />}

      {tab === "payment" && studentId && management.data && (
        <div className="space-y-4">
          <section className="card">
            <h2 className="mb-4 text-lg font-semibold">Collect fee payment</h2>
            {!management.data.structure && paymentType !== "misc" && <p role="status" className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">Save this student’s fee structure before recording a payment.</p>}
            <div className="mb-4 flex flex-wrap gap-2">
              <button type="button" className={paymentType === "one-time" ? "btn-primary" : "btn-ghost"} onClick={() => { setPaymentType("one-time"); setAmount(""); savePayment.reset(); }}>One-time fee</button>
              <button type="button" className={paymentType === "monthly" ? "btn-primary" : "btn-ghost"} onClick={() => { setPaymentType("monthly"); setAmount(""); savePayment.reset(); }}>School fee · monthly</button>
              <button type="button" className={paymentType === "misc" ? "btn-primary" : "btn-ghost"} onClick={() => { setPaymentType("misc"); setAmount(""); savePayment.reset(); }}>Miscellaneous{miscTotals.due > 0 ? ` · ${money(miscTotals.due)} due` : ""}</button>
              <button type="button" className={paymentType === "advance" ? "btn-primary" : "btn-ghost"} onClick={() => { setPaymentType("advance"); setAmount(""); savePayment.reset(); }}>Advance deposit</button>
            </div>
            <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-green-100 bg-green-50 px-3 py-2 text-sm text-green-800">
              <span>Advance balance: <strong>{money(advanceBalance)}</strong></span>
              {paymentType !== "advance" && advanceBalance > 0 && <label className="flex items-center gap-2"><input type="checkbox" checked={useAdvance} onChange={(event) => setUseAdvance(event.target.checked)} /> Use advance for this fee</label>}
              {paymentType === "advance" && <span className="text-green-700">Money paid ahead of time is saved here and can be applied to any later fee.</span>}
            </div>
            {paymentType === "monthly" && (
              <div className="mb-4 grid max-w-xl grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Month"><select className="input" value={`${month}-${year}`} onChange={(event) => { const [nextMonth, nextYear] = event.target.value.split("-"); setMonth(nextMonth); setYear(nextYear); setAmount(""); }}>{
                  allMonthsForAcademicYear(currentAcademicYear).map((item) => <option key={`${item.month}-${item.year}`} value={`${item.month}-${item.year}`} disabled={periodBefore(item.year, item.month, billingStart)}>{monthNames[item.month - 1]} {item.year}{periodBefore(item.year, item.month, billingStart) ? " · not billed" : ""}</option>)
                }</select></Field>
                <Field label="School fee this month">{money(monthlyFee)}</Field>
              </div>
            )}
            {paymentType === "misc" && (
              <div className="mb-4 grid max-w-xl grid-cols-1 gap-3">
                <Field label="Miscellaneous charge"><select className="input w-full" value={miscFeeId} onChange={(event) => { setMiscFeeId(event.target.value); setAmount(""); savePayment.reset(); }}>
                  <option value="">Select a charge</option>
                  {miscFees.filter((fee) => fee.dueAmount > 0 || fee._id === miscFeeId).map((fee) => <option key={fee._id} value={fee._id}>{fee.title}{fee.quantity > 1 ? ` × ${fee.quantity}` : ""} · {formatDate(fee.chargedOn)} · {money(fee.dueAmount)} due</option>)}
                </select></Field>
                {!miscFees.some((fee) => fee.dueAmount > 0) && <p className="text-sm text-slate-500">No unpaid miscellaneous charges. Add one from the <button type="button" className="text-brand-700 hover:underline" onClick={() => setTab("misc")}>Miscellaneous fees</button> tab.</p>}
              </div>
            )}
            {paymentType === "one-time" && (
              <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {management.data.items.map((item) => <div key={item.name} className="flex justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm"><span>{item.name}</span><span className="font-medium">{money(item.amount)}</span></div>)}
              </div>
            )}
            {selectedMonthNotBilled && <p role="status" className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">Monthly fees for this student start from {monthNames[billingStart.month - 1]} {billingStart.year}. Change “Monthly fee charged from” in the Fee structure tab to bill earlier months.</p>}
            {paymentType !== "advance" && <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl bg-slate-50 p-3"><span className="block text-xs text-slate-500">Total fee</span><strong>{money(paymentTotal)}</strong></div>
              <div className="rounded-xl bg-slate-50 p-3"><span className="block text-xs text-slate-500">Previously paid</span><strong>{money(paymentPreviouslyPaid)}</strong></div>
              <div className="rounded-xl bg-amber-50 p-3"><span className="block text-xs text-amber-700">Due amount</span><strong className="text-amber-900">{money(selectedMonthNotBilled ? 0 : due)}</strong></div>
            </div>}
            <form className="mt-4 grid grid-cols-1 items-end gap-3 sm:grid-cols-3" onSubmit={calculatePayment}>
              <Field label={paymentType === "advance" ? "Advance amount received" : "Cash received"}><div className="relative"><span className="absolute left-3 top-2.5 text-slate-400">₹</span><input className="input w-full pl-8" type="number" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} disabled={!canCollect || (paymentType !== "advance" && !due)} /></div></Field>
              <Field label="Remarks"><input className="input w-full" value={remarks} onChange={(event) => setRemarks(event.target.value)} placeholder="Optional" /></Field>
              <button className="btn-primary justify-center" disabled={savePayment.isPending || !canSubmit}>{savePayment.isPending ? "Saving…" : "Calculate & save payment"}</button>
            </form>
            {paymentType !== "advance" && due > 0 && canCollect && (advanceToUse > 0 || cashEntered > 0) && (
              <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700">
                {advanceToUse > 0 && <>{money(advanceToUse)} from advance · </>}
                {money(cashToFee)} cash toward this fee · remaining due {money(Math.max(0, due - creditedNow))}
                {cashToAdvance > 0 && <> · <strong className="text-green-700">{money(cashToAdvance)} extra saved as advance</strong></>}
              </p>
            )}
            {savePayment.isError && <p role="alert" className="mt-3 text-sm text-red-600">{savePayment.error.response?.data?.error || "Could not save payment"}</p>}
          </section>

          {receipt && <Receipt payment={receipt.payment} student={receipt.student} />}
          {paymentType === "monthly" && management.data.structure && (
            <div className="card">
              <h3 className="mb-3 font-semibold">Monthly payment status</h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {academicMonths.map((item) => {
                  const paidAmount = monthlyPaidByPeriod.get(`${item.month}-${item.year}`) || 0;
                  const notBilled = periodBefore(item.year, item.month, billingStart);
                  return <div key={`${item.month}-${item.year}`} className={`rounded-lg border border-slate-100 p-3 ${notBilled ? "opacity-50" : ""}`}><span className="block text-sm font-medium">{monthNames[item.month - 1]} {item.year}</span><span className="mt-1 block text-xs text-slate-500">{notBilled ? "Not billed (before fee start)" : `${money(paidAmount)} / ${money(monthlyFee)} · ${statusFor(monthlyFee, paidAmount)}`}</span></div>;
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "history" && studentId && management.data && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[["Total", oneTimeTotal + monthlyHistoryTotal + miscTotals.total], ["Paid", oneTimePaid + monthlyHistoryPaid + miscTotals.paid], ["Due", Math.max(0, oneTimeTotal - oneTimePaid) + Math.max(0, monthlyHistoryTotal - monthlyHistoryPaid) + miscTotals.due]].map(([label, value]) => <div key={label} className="card"><span className="block text-sm text-slate-500">{label}</span><strong className="mt-1 block text-xl">{money(value)}</strong></div>)}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="card"><h3 className="mb-2 font-semibold">One-time</h3><div className="text-sm">Total {money(oneTimeTotal)} · Paid {money(oneTimePaid)} · Due {money(Math.max(0, oneTimeTotal - oneTimePaid))}</div></div>
            <div className="card"><h3 className="mb-2 font-semibold">Monthly</h3><div className="text-sm">Total {money(monthlyHistoryTotal)} · Paid {money(monthlyHistoryPaid)} · Due {money(Math.max(0, monthlyHistoryTotal - monthlyHistoryPaid))}</div></div>
            <div className="card"><h3 className="mb-2 font-semibold">Miscellaneous</h3><div className="text-sm">Total {money(miscTotals.total)} · Paid {money(miscTotals.paid)} · Due {money(miscTotals.due)}</div></div>
          </div>
          <section className="card p-0 overflow-x-auto">
            <div className="p-4"><h2 className="font-semibold">Payment history · {selectedStudent.user?.name} · Roll {selectedStudent.rollNo || "—"}</h2></div>
            <table className="w-full">
              <thead className="bg-gray-50"><tr><th className="th">Date</th><th className="th">Type</th><th className="th">Month</th><th className="th">Total</th><th className="th">Paid</th><th className="th">Due after payment</th><th className="th">Status</th><th className="th">Receipt</th></tr></thead>
              <tbody>{management.data.payments.map((payment) => <tr key={payment._id} className="border-t border-gray-100"><td className="td">{formatDate(payment.paidAt)}</td><td className="td">{paymentTypeLabel(payment.type)}{payment.type === "misc" && payment.items?.[0] ? ` · ${payment.items[0].name}` : ""}</td><td className="td">{payment.month ? `${monthNames[payment.month - 1]} ${payment.year}` : "—"}</td><td className="td">{money(payment.totalFee)}</td><td className="td">{money(payment.paidAmount)}</td><td className="td">{money(payment.dueAmount)}</td><td className="td">{statusFor(payment.totalFee, payment.totalFee - payment.dueAmount)}</td><td className="td"><button type="button" className="text-brand-700 hover:underline" onClick={() => setReceipt({ payment, student: selectedStudent })}>View / Print</button></td></tr>)}
                {!management.data.payments.length && <tr><td className="td text-center text-slate-500" colSpan="8">No payments recorded for this student.</td></tr>}
              </tbody>
            </table>
          </section>
          <Pagination page={paymentPage} total={management.data.paymentPage.total} limit={25} onChange={setPaymentPage} />
          {receipt && <Receipt payment={receipt.payment} student={receipt.student} />}
        </div>
      )}

      {tab === "report" && (
        <section>
          <div className="card mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Search"><input className="input w-full" maxLength={100} value={reportSearch} onChange={(event) => setReportSearch(event.target.value)} placeholder="Student, roll, ID, or class" /></Field>
            <Field label="Academic year"><select className="input" value={reportYear} onChange={(event) => { setReportYear(event.target.value); setReportPage(1); }}>{Array.from({ length: 7 }, (_, index) => currentAcademicYear - 3 + index).map((startYear) => <option key={startYear} value={startYear}>{startYear}–{startYear + 1}</option>)}</select></Field>
            <Field label="Month"><select className="input" value={reportMonth} onChange={(event) => { setReportMonth(event.target.value); setReportPage(1); }}><option value="">{reportThroughCurrentMonth ? `Through ${monthNames[currentDate.getMonth()]}` : "All months"}</option>{monthNames.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}</select></Field>
          </div>
          {report.isLoading && <div className="card mb-4 text-sm text-slate-500">Loading fee report…</div>}
          {report.isError && <p role="alert" className="mb-4 text-sm text-red-600">{report.error.response?.data?.error || "Could not load fee report"}</p>}
          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[["Total fee", reportSummary.totalFee], ["Total paid", reportSummary.paidAmount], ["Total due", reportSummary.dueAmount]].map(([label, value]) => <div key={label} className="card"><span className="block text-sm text-slate-500">{label}</span><strong className="mt-1 block text-xl">{money(value)}</strong></div>)}
            <div className="card"><span className="block text-sm text-green-700">Advance held</span><strong className="mt-1 block text-xl text-green-800">{money(report.data?.advanceTotal)}</strong><span className="mt-1 block text-xs text-slate-500">Unused advance of students in this report</span></div>
          </div>
          <div className="card p-0 overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50"><tr><th className="th">Roll No.</th><th className="th">Student</th><th className="th">Class</th><th className="th">Type</th><th className="th">Month</th><th className="th">Total fee</th><th className="th">Paid</th><th className="th">Due</th><th className="th">Status</th><th className="th">Advance balance</th><th className="th">Date</th></tr></thead>
              <tbody>{reportRows.map((row, index) => <tr key={`${row.student._id}-${row.type}-${row.year || "once"}-${row.month || "once"}-${index}`} className="border-t border-gray-100"><td className="td">{row.student.rollNo || "—"}</td><td className="td">{row.student.user?.name || "—"}</td><td className="td">{row.student.class ? `${row.student.class.name} · ${row.student.class.section || "A"}` : "—"}</td><td className="td">{paymentTypeLabel(row.type)}{row.type === "misc" && row.title ? ` · ${row.title}` : ""}</td><td className="td">{row.month ? `${monthNames[row.month - 1]} ${row.year}` : "—"}</td><td className="td">{money(row.totalFee)}</td><td className="td">{money(row.paidAmount)}</td><td className="td">{money(row.dueAmount)}</td><td className="td">{statusFor(row.totalFee, row.paidAmount)}</td><td className={`td ${row.advanceBalance > 0 ? "font-medium text-green-700" : "text-slate-400"}`}>{row.advanceBalance > 0 ? money(row.advanceBalance) : "—"}</td><td className="td">{formatDate(row.date)}</td></tr>)}
                {!report.isLoading && !report.isError && !reportRows.length && <tr><td className="td text-center text-slate-500" colSpan="11">No fee report records found.</td></tr>}
              </tbody>
            </table>
          </div>
          <Pagination page={reportPage} total={report.data?.pageTotal || 0} limit={25} onChange={setReportPage} />
        </section>
      )}
    </div>
  );
}

function Receipt({ payment, student }) {
  const totalPaid = payment.totalFee - payment.dueAmount;
  const advanceUsed = payment.advanceUsed || 0;
  const advanceAdded = payment.advanceAdded || 0;
  const cashReceived = Math.round((payment.paidAmount - advanceUsed + advanceAdded) * 100) / 100;
  return (
    <section className="fee-receipt card border-2 border-slate-200">
      <div className="fee-receipt-actions mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-green-700">Payment saved · Receipt {payment.receiptNo}</h2>
        <button type="button" className="btn-primary justify-center" onClick={() => window.print()}>Print / Save receipt</button>
      </div>
      <div className="text-center">
        <h2 className="text-xl font-bold">Baal Niketan School</h2>
        <p className="text-sm text-slate-500">Fee payment receipt</p>
      </div>
      <div className="my-4 grid grid-cols-2 gap-2 border-y border-slate-200 py-3 text-sm">
        <div><strong>Student:</strong> {student.user?.name}</div>
        <div><strong>Roll No.:</strong> {student.rollNo || "—"}</div>
        <div><strong>Class:</strong> {student.class ? `${student.class.name} · Section ${student.class.section || "A"}` : "—"}</div>
        <div><strong>Student ID:</strong> {student.admissionNo}</div>
        <div><strong>Receipt:</strong> {payment.receiptNo}</div>
        <div><strong>Date:</strong> {formatDate(payment.paidAt)}</div>
        {payment.type === "monthly" && <div className="col-span-2"><strong>Month:</strong> {monthNames[payment.month - 1]} {payment.year}</div>}
      </div>
      {payment.type !== "monthly" && <div className="mb-4 space-y-1 text-sm">{payment.items.map((item) => <div key={item.name} className="flex justify-between"><span>{item.name}</span><span>{money(item.amount)}</span></div>)}</div>}
      {payment.type === "advance" ? (
        <div className="space-y-2 border-t border-slate-200 pt-3 text-sm">
          <div className="flex justify-between"><span>Advance Received</span><strong>{money(advanceAdded)}</strong></div>
          {payment.advanceBalance != null && <div className="flex justify-between"><span>Advance Balance</span><strong>{money(payment.advanceBalance)}</strong></div>}
        </div>
      ) : (
        <div className="space-y-2 border-t border-slate-200 pt-3 text-sm">
          <div className="flex justify-between"><span>{payment.type === "monthly" ? "Monthly Fee" : payment.type === "misc" ? "Charge Amount" : "Total Fees"}</span><strong>{money(payment.totalFee)}</strong></div>
          <div className="flex justify-between"><span>This Payment</span><strong>{money(payment.paidAmount)}</strong></div>
          {advanceUsed > 0 && <div className="flex justify-between pl-4 text-slate-500"><span>From advance balance</span><span>{money(advanceUsed)}</span></div>}
          {(advanceUsed > 0 || advanceAdded > 0) && <div className="flex justify-between"><span>Cash Received</span><strong>{money(cashReceived)}</strong></div>}
          {advanceAdded > 0 && <div className="flex justify-between text-green-700"><span>Extra Saved as Advance</span><strong>{money(advanceAdded)}</strong></div>}
          <div className="flex justify-between"><span>Total Paid</span><strong>{money(totalPaid)}</strong></div>
          <div className="flex justify-between"><span>Remaining Fee</span><strong>{money(payment.dueAmount)}</strong></div>
          {payment.advanceBalance != null && (advanceUsed > 0 || advanceAdded > 0) && <div className="flex justify-between"><span>Advance Balance</span><strong>{money(payment.advanceBalance)}</strong></div>}
        </div>
      )}
      <div className="mt-12 flex justify-end"><div className="min-w-52 border-t border-slate-500 pt-2 text-center text-sm">Director Signature</div></div>
    </section>
  );
}

function MiscFeesPanel({ student, miscFees, summary, onCollect, onReceipt }) {
  const qc = useQueryClient();
  const [form, setForm] = useState(emptyMiscForm);
  const [editingId, setEditingId] = useState("");
  const amount = Math.round(Number(form.quantity || 0) * Number(form.unitPrice || 0) * 100) / 100;

  function refresh() {
    qc.invalidateQueries({ queryKey: ["fee-management", student._id] });
    qc.invalidateQueries({ queryKey: ["fee-report"] });
  }
  function resetForm() {
    setForm(emptyMiscForm());
    setEditingId("");
  }

  const saveCharge = useMutation({
    mutationFn: (body) => editingId ? api.put(`/fees/misc/${editingId}`, body) : api.post("/fees/misc", body),
    onSuccess: ({ data }) => {
      refresh();
      if (data?.payment) onReceipt(data.payment);
      resetForm();
    },
  });
  const deleteCharge = useMutation({
    mutationFn: (id) => api.delete(`/fees/misc/${id}`),
    onSuccess: refresh,
  });

  function submit(event) {
    event.preventDefault();
    const body = {
      category: form.category,
      title: form.title,
      quantity: Number(form.quantity || 1),
      unitPrice: Number(form.unitPrice),
      chargedOn: form.chargedOn || undefined,
      dueDate: form.dueDate || undefined,
      remarks: form.remarks || undefined,
    };
    saveCharge.mutate(editingId ? body : { ...body, student: student._id, collectNow: Number(form.collectNow || 0) });
  }

  function startEdit(fee) {
    saveCharge.reset();
    setEditingId(fee._id);
    setForm({
      category: fee.category || "other",
      title: fee.title,
      quantity: String(fee.quantity || 1),
      unitPrice: String(fee.unitPrice ?? fee.amount),
      chargedOn: fee.chargedOn ? toDateInput(fee.chargedOn) : todayInput(),
      dueDate: toDateInput(fee.dueDate),
      remarks: fee.remarks || "",
      collectNow: "",
    });
  }

  return (
    <div className="space-y-4">
      <form className="card" onSubmit={submit}>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{editingId ? "Edit miscellaneous charge" : "Add miscellaneous charge"} · {student.user?.name}</h2>
            <p className="text-sm text-slate-500">For anything bought or charged during the session outside the fee structure — e.g. a uniform bought in September, extra books, a trip, or a fine.</p>
          </div>
          <div className="grid grid-cols-3 gap-3 text-right text-sm">
            <div><span className="block text-xs text-slate-500">Charged</span><strong>{money(summary.total)}</strong></div>
            <div><span className="block text-xs text-slate-500">Collected</span><strong className="text-green-700">{money(summary.paid)}</strong></div>
            <div><span className="block text-xs text-amber-700">Due</span><strong className="text-amber-900">{money(summary.due)}</strong></div>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Category"><select className="input w-full" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>{miscCategories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
          <Field label="Item / description"><input className="input w-full" maxLength={120} required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="e.g. Winter uniform set" /></Field>
          <Field label="Quantity"><input className="input w-full" type="number" min="1" max="1000" step="1" required value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })} /></Field>
          <Field label="Price per item"><div className="relative"><span className="absolute left-3 top-2.5 text-slate-400">₹</span><input className="input w-full pl-8" type="number" min="0.01" step="0.01" required value={form.unitPrice} onChange={(event) => setForm({ ...form, unitPrice: event.target.value })} /></div></Field>
          <Field label="Date charged"><DateInput className="input w-full" value={form.chargedOn} onChange={(chargedOn) => setForm({ ...form, chargedOn })} /></Field>
          <Field label="Due date (optional)"><DateInput className="input w-full" value={form.dueDate} onChange={(dueDate) => setForm({ ...form, dueDate })} /></Field>
          <Field label="Remarks"><input className="input w-full" maxLength={500} value={form.remarks} onChange={(event) => setForm({ ...form, remarks: event.target.value })} placeholder="Optional" /></Field>
          {!editingId && <Field label="Collect now (optional)"><div className="relative"><span className="absolute left-3 top-2.5 text-slate-400">₹</span><input className="input w-full pl-8" type="number" min="0" max={amount || undefined} step="0.01" value={form.collectNow} onChange={(event) => setForm({ ...form, collectNow: event.target.value })} placeholder="0" /></div></Field>}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="font-semibold">Charge amount: {money(amount)}{!editingId && Number(form.collectNow) > 0 && <span className="ml-3 text-sm font-normal text-slate-500">Collecting {money(form.collectNow)} now · {money(Math.max(0, amount - Number(form.collectNow)))} stays due</span>}</p>
          <div className="flex gap-2">
            {editingId && <button type="button" className="btn-ghost" onClick={() => { resetForm(); saveCharge.reset(); }}>Cancel edit</button>}
            <button className="btn-primary justify-center" disabled={saveCharge.isPending || amount <= 0 || (!editingId && Number(form.collectNow) > amount)}>{saveCharge.isPending ? "Saving…" : editingId ? "Save changes" : Number(form.collectNow) > 0 ? "Add charge & save payment" : "Add charge"}</button>
          </div>
        </div>
        {saveCharge.isError && <p role="alert" className="mt-3 text-sm text-red-600">{saveCharge.error.response?.data?.error || "Could not save the charge"}</p>}
        {saveCharge.isSuccess && <p className="mt-3 text-sm text-green-700">Charge saved.</p>}
      </form>

      <section className="card p-0 overflow-x-auto">
        <div className="p-4"><h3 className="font-semibold">Miscellaneous charges this student has</h3></div>
        <table className="w-full">
          <thead className="bg-gray-50"><tr><th className="th">Date</th><th className="th">Item</th><th className="th">Category</th><th className="th">Amount</th><th className="th">Paid</th><th className="th">Due</th><th className="th">Status</th><th className="th">Actions</th></tr></thead>
          <tbody>{miscFees.map((fee) => <tr key={fee._id} className="border-t border-gray-100">
            <td className="td">{formatDate(fee.chargedOn)}</td>
            <td className="td"><div>{fee.title}{fee.quantity > 1 ? ` × ${fee.quantity}` : ""}</div>{fee.dueDate && <div className="text-xs text-slate-500">Due by {formatDate(fee.dueDate)}</div>}</td>
            <td className="td">{fee.categoryLabel}</td>
            <td className="td">{money(fee.amount)}</td><td className="td">{money(fee.paidAmount)}</td><td className="td">{money(fee.dueAmount)}</td>
            <td className="td"><span className={`rounded px-2 py-0.5 text-xs ${fee.dueAmount === 0 ? "bg-green-100 text-green-700" : fee.paidAmount > 0 ? "bg-amber-100 text-amber-700" : "bg-red-100 text-red-700"}`}>{statusFor(fee.amount, fee.paidAmount)}</span></td>
            <td className="td whitespace-nowrap">
              {fee.dueAmount > 0 && <button type="button" className="mr-3 text-green-700 hover:underline" onClick={() => onCollect(fee)}>Collect</button>}
              <button type="button" className="mr-3 text-brand-700 hover:underline" onClick={() => startEdit(fee)}>Edit</button>
              {fee.paidAmount === 0 && <button type="button" className="text-red-600 hover:underline" onClick={() => confirm(`Delete the charge "${fee.title}"?`) && deleteCharge.mutate(fee._id)}>Delete</button>}
            </td>
          </tr>)}
            {!miscFees.length && <tr><td className="td text-center text-slate-500" colSpan="8">No miscellaneous charges yet.</td></tr>}
          </tbody>
        </table>
        {deleteCharge.isError && <p role="alert" className="p-4 text-sm text-red-600">{deleteCharge.error.response?.data?.error || "Could not delete the charge"}</p>}
      </section>
    </div>
  );
}
