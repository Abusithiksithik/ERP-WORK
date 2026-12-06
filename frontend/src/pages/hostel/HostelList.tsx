import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { FiEdit2, FiDollarSign, FiX, FiSearch, FiClock, FiCalendar, FiRefreshCw, FiTrash2, FiPlus, FiPrinter, FiDownload, FiSettings, FiCheck, FiHome, FiCreditCard, FiCheckCircle } from 'react-icons/fi';
import { toast } from 'react-toastify';
import api from '../../api/axios';
import { useNavigate } from 'react-router-dom';

interface HostelStudent {
  hostel_record_id: number;
  has_fee_schedule: boolean;
  student_id: number;
  student_code: string;
  full_name: string;
  mobile: string;
  course_name: string | null;
  batch_name: string | null;
  period_id: number | null;
  period_from: string | null;
  period_to: string | null;
  hostel_fee: number;
  mess_fee: number;
  total_fee: number;
  cumulative_total_fee: number;
  discount: number;
  paid_amount: number;
  period_paid_amount: number;
  period_last_payment_date: string | null;
  period_last_payment_amount: number;
  pending_balance: number;
  notes: string | null;
  joining_date: string | null;
  course_duration: string | null;
}

interface HostelPayment {
  id: number;
  amount: number;
  payment_date: string;
  payment_method: string;
  reference: string | null;
  notes: string | null;
  recorded_by_name: string | null;
  created_at: string;
}

interface HostelFeePeriod {
  period_id: number;
  period_from: string;
  period_to: string;
  hostel_fee: number;
  mess_fee: number;
  total_fee: number;
  discount: number;
  paid_amount: number;
  pending_balance: number;
  payment_count: number;
  is_deleted?: boolean;
}

interface HostelFeeRevision {
  id: number;
  effective_from: string;
  effective_to: string;
  previous_hostel_fee: number | null;
  previous_mess_fee: number | null;
  new_hostel_fee: number;
  new_mess_fee: number;
  notes: string | null;
  created_at: string;
  changed_by_name: string | null;
}

interface HostelHistory {
  active_schedule: { id: number; start_date: string; end_date: string; created_at: string } | null;
  summary: { months: number; total_fee: number; total_paid: number; total_pending: number };
  periods: HostelFeePeriod[];
  payments: (HostelPayment & { period_id: number | null; period_from: string | null; period_to: string | null })[];
  revisions: HostelFeeRevision[];
}

const toNum = (v: unknown): number => {
  const n = parseFloat(String(v ?? '0'));
  return Number.isNaN(n) ? 0 : n;
};

const fmt = (v: unknown): string =>
  '₹' + toNum(v).toLocaleString('en-IN', { minimumFractionDigits: 0 });
const selectedMonthPending = (student: HostelStudent) => Math.max(0, student.total_fee - student.discount - student.period_paid_amount);

const localISO = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const monthValue = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const monthStartFor = (value: string) => `${value}-01`;
const monthEndFor = (value: string) => {
  const [year, month] = value.split('-').map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  return `${value}-${String(lastDay).padStart(2, '0')}`;
};
const monthLabel = (value: string) => {
  const [year, month] = value.split('-').map(Number);
  if (!year || !month) return value;
  return new Date(year, month - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
};
const academicStartYear = (d = new Date()) => d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
const monthsFromJoiningToCurrent = (joiningDate: string | null | undefined, currentMonth: string) => {
  const start = joiningDate ? joiningDate.slice(0, 7) : currentMonth;
  if (!/^\d{4}-\d{2}$/.test(start) || start > currentMonth) return [];
  const [startYear, startMonth] = start.split('-').map(Number);
  const [endYear, endMonth] = currentMonth.split('-').map(Number);
  const count = (endYear - startYear) * 12 + endMonth - startMonth + 1;
  return Array.from({ length: Math.max(0, count) }, (_, index) => monthValue(new Date(startYear, startMonth - 1 + index, 1)));
};
const studentAcademicYear = (student: HostelStudent): string => {
  // Derive the year from the existing batch range (e.g. 2025-2027).
  const batch = String(student.batch_name || '').match(/(20\d{2})\s*[-–/]\s*(20\d{2})/);
  const startYear = batch ? Number(batch[1]) : (student.joining_date ? Number(student.joining_date.slice(0, 4)) : NaN);
  if (!Number.isFinite(startYear)) return '—';
  const now = new Date();
  const currentAcademicYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const year = currentAcademicYear - startYear + 1;
  return year >= 1 ? `${year}${year === 1 ? 'st' : year === 2 ? 'nd' : year === 3 ? 'rd' : 'th'} Year` : '—';
};
const courseMonths = (value: string | null) => {
  const match = String(value || '').toLowerCase().match(/(\d+(?:\.\d+)?)\s*(year|yr|month|mo)/);
  if (!match) return 12;
  const amount = Number(match[1]);
  return Number.isFinite(amount) && amount > 0 ? (/year|yr/.test(match[2]) ? Math.round(amount * 12) : Math.round(amount)) : 12;
};
const addMonths = (date: string, amount: number) => {
  const [year, month] = date.slice(0, 10).split('-').map(Number);
  const d = new Date(year, month - 1 + amount, 1);
  return localISO(d);
};
const monthAfterDate = (date: string) => {
  const [year, month] = date.slice(0, 7).split('-').map(Number);
  return monthValue(new Date(year, month, 1));
};
const monthDifference = (start: string, endExclusive: string) => {
  if (!/^\d{4}-\d{2}$/.test(start) || !/^\d{4}-\d{2}$/.test(endExclusive)) return 0;
  const [sy, sm] = start.split('-').map(Number);
  const [ey, em] = endExclusive.split('-').map(Number);
  return Math.max(0, (ey * 12 + em) - (sy * 12 + sm));
};

const displayDate = (value: string | null | undefined) => {
  if (!value) return '—';
  const [y, m, d] = String(value).slice(0, 10).split('-');
  return y && m && d ? `${d}-${m}-${y}` : value;
};

const parseDDMMYYYY = (value: string): string | null => {
  const v = value.trim();
  if (!v) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const m = v.match(/^(\d{2})[\/\-](\d{2})[\/\-](\d{4})$/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

interface DateFieldProps {
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  required?: boolean;
  label?: string;
}

const DateField: React.FC<DateFieldProps> = ({ value, onChange, min, max, required, label }) => {
  const [text, setText] = useState(displayDate(value));
  const pickerRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setText(displayDate(value));
  }, [value]);

  const openPicker = () => {
    const picker = pickerRef.current;
    if (!picker) return;
    try {
      if ('showPicker' in picker) (picker as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
      else (picker as HTMLInputElement & { click: () => void }).click();
    } catch {
      (picker as HTMLInputElement & { click: () => void }).click();
    }
  };

  return (
    <div className="hostel-date-field">
      <input
        type="text"
        className="form-control"
        value={text}
        placeholder="DD/MM/YYYY"
        inputMode="numeric"
        aria-label={label || 'Date'}
        required={required}
        onChange={e => {
          const next = e.target.value;
          setText(next);
          const iso = parseDDMMYYYY(next);
          if (iso) onChange(iso);
        }}
        onBlur={() => {
          const iso = parseDDMMYYYY(text);
          if (iso) {
            onChange(iso);
            setText(displayDate(iso));
          } else {
            setText(displayDate(value));
          }
        }}
      />
      <button type="button" className="hostel-date-picker-btn" onClick={openPicker} aria-label={`Open ${label || 'date'} calendar`}>
        <FiCalendar />
      </button>
      <input
        ref={pickerRef}
        type="date"
        value={value || ''}
        min={min}
        max={max}
        tabIndex={-1}
        aria-hidden="true"
        onChange={e => onChange(e.target.value)}
        className="hostel-native-date-picker"
      />
    </div>
  );
};

const normalise = (row: Record<string, unknown>): HostelStudent => ({
  hostel_record_id: toNum(row.hostel_record_id),
  has_fee_schedule: Boolean(row.has_fee_schedule),
  student_id: toNum(row.student_id),
  student_code: String(row.student_code ?? ''),
  full_name: String(row.full_name ?? ''),
  mobile: String(row.mobile ?? ''),
  course_name: row.course_name ? String(row.course_name) : null,
  batch_name: row.batch_name ? String(row.batch_name) : null,
  period_id: row.period_id ? toNum(row.period_id) : null,
  period_from: row.period_from ? String(row.period_from) : null,
  period_to: row.period_to ? String(row.period_to) : null,
  hostel_fee: toNum(row.hostel_fee),
  mess_fee: toNum(row.mess_fee),
  total_fee: toNum(row.total_fee),
  cumulative_total_fee: toNum(row.cumulative_total_fee ?? row.total_fee),
  discount: toNum(row.discount),
  paid_amount: toNum(row.paid_amount),
  period_paid_amount: toNum(row.period_paid_amount),
  period_last_payment_date: row.period_last_payment_date ? String(row.period_last_payment_date).slice(0, 10) : null,
  period_last_payment_amount: toNum(row.period_last_payment_amount),
  pending_balance: toNum(row.pending_balance),
  notes: row.notes ? String(row.notes) : null,
  joining_date: row.joining_date ? String(row.joining_date).slice(0, 10) : null,
  course_duration: row.course_duration ? String(row.course_duration) : null,
});

const HostelList: React.FC = () => {
  const navigate = useNavigate();
  const [students, setStudents] = useState<HostelStudent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [hostelTab, setHostelTab] = useState<'billing' | 'outstanding' | 'students'>('students');
  const [periodMonth, setPeriodMonth] = useState(monthValue(new Date()));
  const [billDrafts, setBillDrafts] = useState<Record<number, { hostel_fee: string; mess_fee: string }>>({});
  const [billingStudentId, setBillingStudentId] = useState('');
  const [billingYearFilter, setBillingYearFilter] = useState('all');
  const [billingFees, setBillingFees] = useState({ hostel_fee: '', mess_fee: '' });
  const [outstandingRows, setOutstandingRows] = useState<Record<number, HostelStudent>>({});
  const [outstandingMonths, setOutstandingMonths] = useState<Record<number, string>>({});
  const currentMonth = monthValue(new Date());


  const periodFrom = monthStartFor(periodMonth);
  const periodTo = monthEndFor(periodMonth);

  const [editModal, setEditModal] = useState(false);
  const [editTarget, setEditTarget] = useState<HostelStudent | null>(null);
  const [feeForm, setFeeForm] = useState({ hostel_fee: '', mess_fee: '', start_date: '', end_date: '', notes: '' });
  const [savingFee, setSavingFee] = useState(false);
  const [feeSaveError, setFeeSaveError] = useState('');
  const [returnToHistory, setReturnToHistory] = useState(false);
  const [editPeriodsSnapshot, setEditPeriodsSnapshot] = useState<HostelFeePeriod[]>([]);
  const [feeMode, setFeeMode] = useState<'create' | 'revision'>('create');

  const [payModal, setPayModal] = useState(false);
  const [payTarget, setPayTarget] = useState<HostelStudent | null>(null);
  const [payForm, setPayForm] = useState({ amount: '', payment_date: localISO(new Date()), payment_method: 'cash', reference: '', notes: '' });
  const [savingPay, setSavingPay] = useState(false);

  const [discountModal, setDiscountModal] = useState(false);
  const [discountTarget, setDiscountTarget] = useState<HostelStudent | null>(null);
  const [discountAmount, setDiscountAmount] = useState('');
  const [savingDiscount, setSavingDiscount] = useState(false);

  const [historyModal, setHistoryModal] = useState(false);
  const [historyTarget, setHistoryTarget] = useState<HostelStudent | null>(null);
  const [hostelHistory, setHostelHistory] = useState<HostelHistory | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [deletingHistory, setDeletingHistory] = useState(false);
  const [savingMonthlyAction, setSavingMonthlyAction] = useState(false);
  const [receiptTarget, setReceiptTarget] = useState<HostelStudent | null>(null);
  const [receiptPaymentDate, setReceiptPaymentDate] = useState(localISO(new Date()));
  const [receiptAmount, setReceiptAmount] = useState('');
  const [receiptStaff, setReceiptStaff] = useState('');
  const [staffSettingsOpen, setStaffSettingsOpen] = useState(false);
  const [staffDraft, setStaffDraft] = useState('');
  const [billPrintOpen, setBillPrintOpen] = useState(false);
  const [selectedBillPrintIds, setSelectedBillPrintIds] = useState<number[]>([]);
  const [seniorStaff, setSeniorStaff] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('hostel_senior_staff') || '[]'); } catch { return []; } });



  const load = useCallback(async () => {
    try {
      setLoading(true);
      const params: Record<string, string> = { period_month: periodMonth };
      if (search.trim()) params.search = search.trim();
      const r = await api.get('/hostel', { params });
      setStudents((r.data.data || []).map((row: Record<string, unknown>) => normalise(row)));
      setOutstandingRows({});
      setOutstandingMonths({});
    } catch {
      toast.error('Failed to load hostel students');
    } finally {
      setLoading(false);
    }
  }, [periodMonth, search]);

  useEffect(() => { load(); }, [load]);

  const billingStudent = billingStudentId ? students.find(s => String(s.hostel_record_id) === billingStudentId) || null : null;
  const billingYearStudents = students.filter(s => billingYearFilter === 'all' || studentAcademicYear(s) === billingYearFilter);
  const billingVisibleStudents = billingYearStudents.filter(s => !billingStudentId || String(s.hostel_record_id) === billingStudentId);
  const dashboardStudents = hostelTab === 'billing' ? billingVisibleStudents : students;
  const totalStudents = dashboardStudents.length;
  const totalFee = useMemo(() => dashboardStudents.reduce((s, r) => s + r.cumulative_total_fee, 0), [dashboardStudents]);
  const tillMonthLabel = useMemo(() => { const [year, month] = periodMonth.split('-').map(Number); return `${new Date(year, month - 1, 1).toLocaleString('en-IN', { month: 'long' })} ${year}`; }, [periodMonth]);
  const totalPaid = useMemo(() => dashboardStudents.reduce((s, r) => s + r.paid_amount, 0), [dashboardStudents]);
  const totalPending = useMemo(() => dashboardStudents.reduce((s, r) => s + r.pending_balance, 0), [dashboardStudents]);
  // Only students with an actually raised, non-zero bill for the selected month are printable.
  const raisedBillStudents = billingVisibleStudents.filter(s => Boolean(s.period_id) && s.total_fee > 0);
  const selectedBillPrintStudents = raisedBillStudents.filter(s => selectedBillPrintIds.includes(s.hostel_record_id));
  // The month selector starts at the selected student's joining month. For All Students,
  // start at the earliest joining month in the currently selected year group.
  const billingMonthStart = billingStudent?.joining_date
    ? billingStudent.joining_date.slice(0, 7)
    : billingYearStudents.map(s => s.joining_date?.slice(0, 7)).filter((v): v is string => Boolean(v)).sort()[0];
  const billingMonthOptions = monthsFromJoiningToCurrent(billingMonthStart, currentMonth);
  useEffect(() => {
    if (billingMonthOptions.length && !billingMonthOptions.includes(periodMonth)) {
      setPeriodMonth(billingMonthOptions[billingMonthOptions.length - 1]);
    }
  }, [billingStudentId, billingYearFilter, billingMonthOptions.join(','), periodMonth]);
  const submitSelectedBill = () => {
    const student = billingStudent;
    if (!student) { toast.error('Select a student first'); return; }
    if (!student.has_fee_schedule) { toast.info('Create the student hostel setup first'); return; }
    void raiseMonthlyBill(student);
  };

  const openEdit = async (s: HostelStudent) => {
    setReturnToHistory(false);
    setFeeSaveError('');
    setEditTarget(s);
    {
      // Re-check the authoritative history before deciding whether this is a new setup.
      // This prevents an already-created schedule from showing Create Student again.
      try {
        const response = await api.get(`/hostel/${s.hostel_record_id}/history`);
        const data = response.data?.data || {};
        const schedule = data.active_schedule;
        const rawPeriods = (data.periods || []) as Record<string, unknown>[];
        const periods = rawPeriods.map(p => ({
          period_id: toNum(p.period_id), period_from: String(p.period_from || ''), period_to: String(p.period_to || ''),
          hostel_fee: toNum(p.hostel_fee), mess_fee: toNum(p.mess_fee), total_fee: toNum(p.total_fee), discount: toNum(p.discount),
          paid_amount: toNum(p.paid_amount), pending_balance: toNum(p.pending_balance), payment_count: toNum(p.payment_count),
        } as HostelFeePeriod));
        setEditPeriodsSnapshot(periods);
        if (!schedule) {
          setStudents(previous => previous.map(item => item.hostel_record_id === s.hostel_record_id ? { ...item, has_fee_schedule: false } : item));
          setEditPeriodsSnapshot([]);
          toast.info('No active fee schedule exists. Create a new schedule.');
          setFeeMode('create');
          const joinDateRaw = String(s.joining_date || periodFrom || localISO(new Date())).slice(0, 10);
          const joinDate = /^\d{4}-\d{2}-\d{2}$/.test(joinDateRaw) && !Number.isNaN(new Date(`${joinDateRaw}T00:00:00`).getTime()) ? joinDateRaw : localISO(new Date());
          const joiningMonth = joinDate.slice(0, 7);
          const endMonth = monthValue(new Date(`${addMonths(joinDate, courseMonths(s.course_duration))}T00:00:00`));
          setFeeForm({ hostel_fee: '0', mess_fee: '0', start_date: joiningMonth, end_date: monthValue(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1)), notes: '' });
        } else {
          setStudents(previous => previous.map(item => item.hostel_record_id === s.hostel_record_id ? { ...item, has_fee_schedule: true } : item));
          setEditTarget({ ...s, has_fee_schedule: true, period_from: String(schedule.start_date || s.period_from || '') });
          const startMonth = monthValue(new Date(`${String(schedule.start_date).slice(0, 10)}T00:00:00`));
          const endMonth = monthAfterDate(String(schedule.end_date)); // fixed exclusive end month
          const ordered = [...periods].sort((a, b) => String(a.period_from).localeCompare(String(b.period_from)));
          const firstUnpaid = ordered.find(p => toNum(p.paid_amount) === 0 && toNum(p.pending_balance) > 0);
          const paid = ordered.filter(p => toNum(p.paid_amount) > 0);
          const defaultEffective = firstUnpaid
            ? monthValue(new Date(`${String(firstUnpaid.period_from).slice(0, 10)}T00:00:00`))
            : paid.length ? monthAfterDate(String(paid[paid.length - 1].period_from)) : startMonth;
          const effective = defaultEffective < startMonth ? startMonth : defaultEffective >= endMonth ? startMonth : defaultEffective;
          const currentRate = ordered.find(p => String(p.period_from).slice(0, 7) === effective) || ordered[ordered.length - 1];
          setFeeMode('revision');
          setFeeForm({
            hostel_fee: String(toNum(currentRate?.hostel_fee ?? s.hostel_fee)),
            mess_fee: String(toNum(currentRate?.mess_fee ?? s.mess_fee)),
            start_date: effective,
            end_date: endMonth,
            notes: '',
          });
        }
      } catch (err: any) {
        toast.error(err.response?.data?.message || 'Could not load this student fee schedule');
        return;
      }
    }
    setEditModal(true);
  };

  const handleSaveFee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    const hf = parseFloat(feeForm.hostel_fee);
    const mf = parseFloat(feeForm.mess_fee);
    if (!Number.isFinite(hf) || hf < 0 || !Number.isFinite(mf) || mf < 0) {
      toast.error('Enter valid hostel and mess fees');
      return;
    }
    const scheduleEnd = feeMode === 'create' ? monthValue(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1)) : feeForm.end_date;
    if (!/^\d{4}-\d{2}$/.test(feeForm.start_date) || (feeMode === 'revision' && (!/^\d{4}-\d{2}$/.test(scheduleEnd) || feeForm.start_date > scheduleEnd))) {
      toast.error('Choose a valid start month');
      return;
    }
    if (feeForm.start_date < '2025-01' || scheduleEnd > '2030-12') {
      toast.error('Fee dates must be between January 2025 and December 2030');
      return;
    }
    setSavingFee(true);
    setFeeSaveError('');
    try {
      const endpoint = feeMode === 'revision'
        ? `/hostel/${editTarget.hostel_record_id}/revision`
        : `/hostel/${editTarget.hostel_record_id}`;
      await api.put(endpoint, {
        hostel_fee: feeMode === 'create' ? 0 : hf, mess_fee: feeMode === 'create' ? 0 : mf, period_from: `${feeForm.start_date}-01`, period_to: `${scheduleEnd}-01`, notes: feeMode === 'create' ? null : (feeForm.notes || null),
      });
      toast.success(feeMode === 'revision' ? 'Future monthly fees updated successfully' : 'Fee schedule created successfully');
      setEditModal(false);
      if (returnToHistory) {
        setReturnToHistory(false);
        await openHistory(editTarget);
      }
      await load();
    } catch (err: any) {
      const message = err.response?.data?.message || 'Failed to update fees';
      setFeeSaveError(message);
      toast.error(message);
    } finally { setSavingFee(false); }
  };

  const loadOutstandingMonth = async (student: HostelStudent, month: string) => {
    try {
      const response = await api.get('/hostel', { params: { period_month: month, search: student.student_code } });
      const row = (response.data.data || []).map((item: Record<string, unknown>) => normalise(item)).find((item: HostelStudent) => item.hostel_record_id === student.hostel_record_id);
      if (!row) { toast.info('No hostel month record is available for this student.'); return; }
      setOutstandingRows(previous => ({ ...previous, [student.hostel_record_id]: row }));
      setOutstandingMonths(previous => ({ ...previous, [student.hostel_record_id]: month }));
    } catch (err: any) { toast.error(err.response?.data?.message || 'Unable to load this student month'); }
  };

  const raiseMonthlyBill = async (student: HostelStudent) => {
    const draft = String(billingStudent?.hostel_record_id) === String(student.hostel_record_id)
      ? billingFees
      : billDrafts[student.hostel_record_id] || { hostel_fee: '', mess_fee: '' };
    const hostelFee = Number(draft.hostel_fee || 0), messFee = Number(draft.mess_fee || 0);
    if (hostelFee < 0 || messFee < 0 || hostelFee + messFee <= 0) { toast.error('Enter Hostel Fee or Mess Fee greater than zero'); return; }
    try {
      await api.put(`/hostel/${student.hostel_record_id}/monthly-bill`, { period_month: periodMonth, hostel_fee: hostelFee, mess_fee: messFee });
      toast.success(`${monthLabel(periodMonth)} bill raised for ${student.full_name}`);
      await load();
    } catch (err: any) { toast.error(err.response?.data?.message || 'Failed to raise bill'); }
  };

  const openPay = (s: HostelStudent) => {
    if (!s.period_id) {
      toast.error('Set the hostel fee period first');
      return;
    }
    setPayTarget(s);
    setPayForm({ amount: '', payment_date: localISO(new Date()), payment_method: 'cash', reference: '', notes: '' });
    setPayModal(true);
  };

  const handleSavePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget || !payTarget.period_id) return;
    const amt = parseFloat(payForm.amount);
    if (!Number.isFinite(amt) || amt <= 0) { toast.error('Enter a valid amount greater than 0'); return; }
    setSavingPay(true);
    try {
      await api.post(`/hostel/${payTarget.hostel_record_id}/payments`, {
        amount: amt,
        payment_date: payForm.payment_date,
        payment_method: payForm.payment_method,
        reference: payForm.reference || null,
        notes: payForm.notes || null,
        period_id: payTarget.period_id,
      });
      toast.success('Payment recorded successfully');
      setPayModal(false);
      setReceiptTarget(payTarget);
      setReceiptAmount(String(amt));
      setReceiptPaymentDate(payForm.payment_date);
      setReceiptStaff(seniorStaff[0] || '');
      await load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to record payment');
    } finally { setSavingPay(false); }
  };

  const openDiscount = (s: HostelStudent) => {
    if (!s.period_id) {
      toast.error('Set the hostel fee period first');
      return;
    }
    setDiscountTarget(s);
    setDiscountAmount(s.discount ? String(s.discount) : '');
    setDiscountModal(true);
  };

  const handleSaveDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discountTarget || !discountTarget.period_id) return;
    const amt = parseFloat(discountAmount);
    if (!Number.isFinite(amt) || amt < 0) { toast.error('Enter a valid discount amount'); return; }
    setSavingDiscount(true);
    try {
      await api.post(`/hostel/${discountTarget.hostel_record_id}/discount`, { discount: amt, period_id: discountTarget.period_id });
      toast.success('Discount applied!');
      setDiscountModal(false);
      await load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to apply discount');
    } finally { setSavingDiscount(false); }
  };

  const openHistory = async (s: HostelStudent) => {
    setHistoryTarget(s);
    setHistoryModal(true);
    setHostelHistory(null);
    setLoadingHistory(true);
    try {
      const r = await api.get(`/hostel/${s.hostel_record_id}/history`);
      const data = r.data.data || {};
      setHostelHistory({
        active_schedule: data.active_schedule ? {
          id: toNum(data.active_schedule.id), start_date: String(data.active_schedule.start_date || ''),
          end_date: String(data.active_schedule.end_date || ''), created_at: String(data.active_schedule.created_at || ''),
        } : null,
        summary: {
          months: toNum(data.summary?.months),
          total_fee: toNum(data.summary?.total_fee),
          total_paid: toNum(data.summary?.total_paid),
          total_pending: toNum(data.summary?.total_pending),
        },
        periods: (data.periods || []).map((p: Record<string, unknown>) => ({
          period_id: toNum(p.period_id), period_from: String(p.period_from || ''), period_to: String(p.period_to || ''),
          hostel_fee: toNum(p.hostel_fee), mess_fee: toNum(p.mess_fee), total_fee: toNum(p.total_fee),
          discount: toNum(p.discount), paid_amount: toNum(p.paid_amount), pending_balance: toNum(p.pending_balance),
          payment_count: toNum(p.payment_count), is_deleted: Boolean(p.is_deleted),
        })),
        payments: (data.payments || []).map((p: Record<string, unknown>) => ({
          id: toNum(p.id), amount: toNum(p.amount), payment_date: String(p.payment_date || ''),
          payment_method: String(p.payment_method || 'cash'), reference: p.reference ? String(p.reference) : null,
          notes: p.notes ? String(p.notes) : null, recorded_by_name: p.recorded_by_name ? String(p.recorded_by_name) : null,
          created_at: String(p.created_at || ''), period_id: p.period_id ? toNum(p.period_id) : null,
          period_from: p.period_from ? String(p.period_from) : null, period_to: p.period_to ? String(p.period_to) : null,
        })),
        revisions: (data.revisions || []).map((r: Record<string, unknown>) => ({
          id: toNum(r.id), effective_from: String(r.effective_from || ''), effective_to: String(r.effective_to || ''),
          previous_hostel_fee: r.previous_hostel_fee == null ? null : toNum(r.previous_hostel_fee),
          previous_mess_fee: r.previous_mess_fee == null ? null : toNum(r.previous_mess_fee),
          new_hostel_fee: toNum(r.new_hostel_fee), new_mess_fee: toNum(r.new_mess_fee),
          notes: r.notes ? String(r.notes) : null, created_at: String(r.created_at || ''),
          changed_by_name: r.changed_by_name ? String(r.changed_by_name) : null,
        })),
      });
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to load hostel fee history');
    } finally { setLoadingHistory(false); }
  };


  const startRevision = () => {
    if (!historyTarget || !hostelHistory) return;
    const periods = hostelHistory.periods;
    if (!periods.length && !hostelHistory.active_schedule) {
      toast.info('Create a fee schedule first.');
      return;
    }
    const lastPeriod = periods[periods.length - 1];
    const fixedEndMonth = monthAfterDate(hostelHistory.active_schedule?.end_date || lastPeriod?.period_to || '');
    const scheduleStartMonth = hostelHistory.active_schedule?.start_date
      ? monthValue(new Date(`${hostelHistory.active_schedule.start_date}T00:00:00`))
      : periods[0]?.period_from
        ? monthValue(new Date(`${periods[0].period_from}T00:00:00`))
        : periodMonth;
    const paidPeriods = periods.filter(p => p.paid_amount > 0).sort((a, b) => a.period_from.localeCompare(b.period_from));
    const lastPaid = paidPeriods[paidPeriods.length - 1];
    const nextMonthAfterLastPaid = (value: string) => {
      const date = new Date(`${value}T00:00:00`);
      date.setMonth(date.getMonth() + 1, 1);
      return monthStartFor(monthValue(date));
    };
    const firstUnpaid = periods.find(p => p.pending_balance > 0 && p.paid_amount === 0);
    const effective = lastPaid ? nextMonthAfterLastPaid(lastPaid.period_from) : (firstUnpaid?.period_from || `${scheduleStartMonth}-01`);
    if (monthValue(new Date(`${effective}T00:00:00`)) >= fixedEndMonth) {
      toast.info('There are no future months left to revise in this fee schedule.');
      return;
    }
    setEditTarget({ ...historyTarget, period_from: hostelHistory.active_schedule?.start_date || historyTarget.period_from });
    setEditPeriodsSnapshot(periods);
    setReturnToHistory(true);
    setHistoryModal(false);
    setFeeMode('revision');
    setFeeSaveError('');
    setFeeForm({
      hostel_fee: String(lastPeriod?.hostel_fee ?? historyTarget.hostel_fee ?? 0),
      mess_fee: String(lastPeriod?.mess_fee ?? historyTarget.mess_fee ?? 0),
      start_date: monthValue(new Date(`${effective}T00:00:00`)),
      end_date: fixedEndMonth,
      notes: '',
    });
    setEditModal(true);
  };

  const startNewScheduleFromHistory = () => {
    if (!historyTarget) return;
    setReturnToHistory(false);
    setEditPeriodsSnapshot([]);
    const joiningDate = historyTarget.joining_date || periodFrom;
    const courseEnd = addMonths(joiningDate, courseMonths(historyTarget.course_duration));
    const lastPeriod = hostelHistory?.periods[hostelHistory.periods.length - 1];
    setEditTarget({ ...historyTarget, period_id: null });
    setFeeMode('create');
    setFeeSaveError('');
    setFeeForm({
      hostel_fee: String(lastPeriod?.hostel_fee ?? historyTarget.hostel_fee ?? 0),
      mess_fee: String(lastPeriod?.mess_fee ?? historyTarget.mess_fee ?? 0),
      start_date: monthValue(new Date(`${joiningDate.slice(0, 10)}T00:00:00`)),
      end_date: monthValue(new Date(`${courseEnd.slice(0, 10)}T00:00:00`)),
      notes: '',
    });
    setHistoryModal(false);
    setEditModal(true);
  };

  const deleteMonthlyFee = async (period: HostelFeePeriod) => {
    if (!historyTarget || period.is_deleted || savingMonthlyAction) return;
    const month = monthLabel(monthValue(new Date(`${period.period_from}T00:00:00`)));
    if (!window.confirm(`Delete ${month} fee from calculations? Payment transaction history will be preserved.`)) return;
    setSavingMonthlyAction(true);
    try {
      await api.delete(`/hostel/${historyTarget.hostel_record_id}/history/periods/${period.period_id}`);
      toast.success(`${month} fee deleted.`);
      await openHistory(historyTarget);
      await load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to delete monthly fee');
    } finally { setSavingMonthlyAction(false); }
  };

  const restoreMonthlyFee = async (period: HostelFeePeriod) => {
    if (!historyTarget || !period.is_deleted || savingMonthlyAction) return;
    const previous = hostelHistory?.periods.filter(p => !p.is_deleted && p.period_from < period.period_from).slice(-1)[0];
    const hostelRaw = window.prompt('Hostel fee for this month (₹):', String(previous?.hostel_fee ?? historyTarget.hostel_fee ?? 0));
    if (hostelRaw === null) return;
    const messRaw = window.prompt('Mess fee for this month (₹):', String(previous?.mess_fee ?? historyTarget.mess_fee ?? 0));
    if (messRaw === null) return;
    const hostelFee = Number(hostelRaw), messFee = Number(messRaw);
    if (!Number.isFinite(hostelFee) || !Number.isFinite(messFee) || hostelFee < 0 || messFee < 0) {
      toast.error('Enter valid non-negative hostel and mess fees.'); return;
    }
    setSavingMonthlyAction(true);
    try {
      await api.post(`/hostel/${historyTarget.hostel_record_id}/history/periods/${period.period_id}/restore`, { hostel_fee: hostelFee, mess_fee: messFee });
      toast.success('Monthly fee added back.');
      await openHistory(historyTarget);
      await load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to add monthly fee');
    } finally { setSavingMonthlyAction(false); }
  };

  const deleteFeeSchedule = async () => {
    if (!historyTarget) return;
    const confirmed = window.confirm(
      `Permanently delete ALL hostel fee data for ${historyTarget.full_name} (${historyTarget.student_code})? This removes every hostel fee period, fee schedule, fee revision, and hostel payment transaction for this student. This cannot be undone.`
    );
    if (!confirmed || deletingHistory) return;
    setDeletingHistory(true);
    try {
      const response = await api.delete(`/hostel/${historyTarget.hostel_record_id}/history`);
      const removed = response.data?.data || {};
      // Update the open modal immediately instead of issuing another history GET
      // for data that the server has just confirmed was deleted.
      setHostelHistory({
        active_schedule: null,
        summary: { months: 0, total_fee: 0, total_paid: 0, total_pending: 0 },
        periods: [], payments: [], revisions: [],
      });
      toast.success(`Hostel fee history cleared. ${toNum(removed.periods_removed)} periods and ${toNum(removed.payments_removed)} payments deleted.`);
      await load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to clear hostel fee history');
    } finally {
      setDeletingHistory(false);
    }
  };

  const openReceipt = (student: HostelStudent) => {
    // A receipt represents one actual payment transaction, not the full monthly fee
    // or the cumulative amount paid. Partial payments are therefore receiptable.
    if (!student.period_id || student.period_last_payment_amount <= 0) {
      toast.info('No payment transaction is available for this month yet.');
      return;
    }
    setReceiptTarget(student);
    setReceiptAmount(String(student.period_last_payment_amount));
    setReceiptPaymentDate(student.period_last_payment_date || localISO(new Date()));
    setReceiptStaff(seniorStaff[0] || '');
  };
  const saveSeniorStaff = () => {
    const names = [...new Set(staffDraft.split(/\n|,/).map(n => n.trim()).filter(Boolean))];
    setSeniorStaff(names);
    localStorage.setItem('hostel_senior_staff', JSON.stringify(names));
    setStaffSettingsOpen(false);
    toast.success('Senior staff list saved on this browser');
  };
  const printHostelBills = () => {
    if (!selectedBillPrintStudents.length) return;
    // Print inside a hidden same-page iframe. Avoid window.open('about:blank'),
    // which desktop WebView wrappers may incorrectly hand to Windows as an external link.
    const printFrame = document.createElement('iframe');
    printFrame.setAttribute('aria-hidden', 'true');
    printFrame.title = 'Hostel bill print';
    printFrame.style.position = 'fixed';
    printFrame.style.right = '0';
    printFrame.style.bottom = '0';
    printFrame.style.width = '0';
    printFrame.style.height = '0';
    printFrame.style.border = '0';
    document.body.appendChild(printFrame);
    const printWindow = printFrame.contentWindow;
    const printDocument = printFrame.contentDocument;
    if (!printWindow || !printDocument) {
      printFrame.remove();
      toast.error('Unable to prepare hostel bill for printing.');
      return;
    }
    const escapeHtml = (value: unknown) => { const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }; return String(value ?? '-').replace(/[&<>"']/g, ch => entities[ch]); };
    const pages = selectedBillPrintStudents.map((student, index) => {
      const total = Math.max(0, student.total_fee - student.discount);
      const paid = student.period_paid_amount;
      const due = Math.max(0, total - paid);
      const billNo = `HB-${student.period_id}-${student.student_code || student.student_id}`;
      const line = (label: string, value: string, extra = '') => `<div class="line ${extra}"><span class="label">${label}</span><b class="value">${value}</b></div>`;
      return `<main class="bill ${index < selectedBillPrintStudents.length - 1 ? 'next-page' : ''}">
        <div class="subtitle">HOSTEL BILL</div><div class="rule"></div>
        ${line('Bill No.', escapeHtml(billNo))}
        ${line('Bill Date', escapeHtml(displayDate(localISO(new Date()))))}
        ${line('Reg. No.', escapeHtml(student.student_code || student.student_id))}
        ${line('Student Name', escapeHtml(student.full_name))}
        ${line('Year', escapeHtml(studentAcademicYear(student)))}
        ${line('Fee Type', 'Hostel / Mess Fee')}
        ${line('Billing Month', escapeHtml(monthLabel(periodMonth)))}
        <div class="rule"></div>
        ${line('Hostel Fee', `₹${fmt(student.hostel_fee)}.00`)}
        ${line('Mess Fee', `₹${fmt(student.mess_fee)}.00`)}
        ${line('Bill Amt.', `₹${fmt(total)}.00`, 'amount-line')}
        ${line('Total Paid', `₹${fmt(paid)}.00`)}
        ${line('Balance Due', `₹${fmt(due)}.00`)}
        <div class="rule"></div>
        ${line('Total Outstanding', `₹${fmt(student.pending_balance)}.00`)}
        <div class="rule"></div><div class="footer">Computer generated bill<br>Thank you</div>
      </main>`;
    }).join('');
    printDocument.open();
    printDocument.write(`<!doctype html><html><head><meta charset="utf-8"><title> </title><style>
      @page{size:80mm auto;margin:0}
      *{box-sizing:border-box}
      html,body{width:80mm!important;margin:0!important;padding:0!important;background:#fff!important;color:#000!important;font-family:Arial,Helvetica,sans-serif!important;overflow:visible!important}
      body{font-size:12px;line-height:1.2}
      .bill{display:block;width:72mm;height:auto;min-height:0;margin:0 auto;padding:1.2mm 0;break-inside:avoid;page-break-inside:avoid}
      .subtitle{text-align:center;font-size:13px;font-weight:700;letter-spacing:.2px;margin:0 0 1mm}
      .rule{border-top:1px dashed #000;margin:1mm 0;height:0}
      .line{display:flex;gap:1.5mm;align-items:flex-start;margin:.65mm 0;line-height:1.15;break-inside:avoid;page-break-inside:avoid}
      .label{width:24mm;flex:0 0 24mm}
      .value{flex:1;min-width:0;overflow-wrap:anywhere;font-weight:700;text-align:left}
      .amount-line .value{font-size:14px;font-weight:800}
      .footer{text-align:center;margin-top:1mm;font-size:8px;line-height:1.15;break-inside:avoid;page-break-inside:avoid}
      .next-page{break-after:page;page-break-after:always}
      @media screen{body{margin:10px auto!important}.bill{border:1px solid #ddd;padding:3mm}}
      @media print{@page{size:80mm auto;margin:0}html,body{width:80mm!important;margin:0!important;padding:0!important}.bill{width:72mm;margin:0 auto;padding:1.2mm 0}.next-page{break-after:page;page-break-after:always}}
    </style></head><body>${pages}</body></html>`);
    printDocument.close();
    const cleanupPrintFrame = () => window.setTimeout(() => printFrame.remove(), 1000);
    printWindow.onafterprint = cleanupPrintFrame;
    window.setTimeout(() => {
      try {
        printWindow.focus();
        printWindow.print();
        window.setTimeout(cleanupPrintFrame, 60000);
      } catch {
        printFrame.remove();
        toast.error('Unable to open the print dialog.');
      }
    }, 300);
  };

  const printReceipt = () => window.print();
  const downloadReceipt = () => {
    if (!receiptTarget) return;
    const html = document.getElementById('hostel-receipt-print')?.outerHTML;
    if (!html) return;
    const blob = new Blob([`<!doctype html><html><head><meta charset=\"utf-8\"><title>Nalam Trust Receipt</title><style>body{font-family:Georgia,serif;padding:25px;color:#172554}.receipt{border:3px double #283c75;padding:28px;max-width:850px;margin:auto;min-height:360px}.brand{text-align:center;font-size:30px;font-weight:bold;letter-spacing:1px}.label{text-align:center;background:#283c75;color:white;width:max-content;margin:8px auto;padding:5px 18px;font-weight:bold}.line{margin:24px 0;border-bottom:1px dotted #333;padding:8px 0}.amount{border:1px solid #283c75;padding:12px;font-size:22px;font-weight:bold;width:180px}.handover{text-align:right;margin-top:40px}</style></head><body>${html}</body></html>`], {type:'text/html'});
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href=url; a.download=`Receipt-${receiptTarget.student_code}-${periodMonth}.html`; a.click(); URL.revokeObjectURL(url);
  };

  const previewTotal = (parseFloat(feeForm.hostel_fee) || 0) + (parseFloat(feeForm.mess_fee) || 0);
  const previewPending = Math.max(0, previewTotal - (editTarget?.discount || 0) - (editTarget?.paid_amount || 0));
  const previewMonths = monthDifference(feeForm.start_date, feeForm.end_date);
  const previewRangeTotal = previewTotal * previewMonths;
  const uniqueEditPeriods = useMemo(() => {
    const byMonth = new Map<string, HostelFeePeriod>();
    for (const period of editPeriodsSnapshot) {
      const month = String(period.period_from || '').slice(0, 7);
      const prior = byMonth.get(month);
      if (!prior || period.period_id > prior.period_id) byMonth.set(month, period);
    }
    return [...byMonth.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, period]) => period);
  }, [editPeriodsSnapshot]);
  const currentScheduleTotal = uniqueEditPeriods.reduce((sum, period) => sum + Math.max(0, period.total_fee - period.discount), 0);
  const replacedFutureTotal = feeMode === 'revision'
    ? uniqueEditPeriods.filter(period => String(period.period_from).slice(0, 7) >= feeForm.start_date && String(period.period_from).slice(0, 7) < feeForm.end_date)
      .reduce((sum, period) => sum + Math.max(0, period.total_fee - period.discount), 0)
    : 0;
  const previewCourseTotal = feeMode === 'revision'
    ? Math.max(0, currentScheduleTotal - replacedFutureTotal + previewRangeTotal)
    : previewRangeTotal;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">🏠 Hostel Management</h1>
          <p className="page-subtitle">Monthly hostel &amp; mess billing, payments and outstanding by student</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => navigate('/students/add')}>
          <FiPlus style={{ marginRight: 6 }} /> Add hostel student
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 14, marginBottom: 18 }}>
        {[
          { label: 'Hostel Students', value: String(totalStudents), icon: <FiHome />, color: 'var(--text-primary)' },
          { label: `Total Fee · till ${tillMonthLabel}`, value: fmt(totalFee), icon: <FiCreditCard />, color: '#f59e0b' },
          { label: 'Total Paid', value: fmt(totalPaid), icon: <FiCheckCircle />, color: '#10b981' },
          { label: 'Total Pending', value: fmt(totalPending), icon: <FiClock />, color: '#ef4444' },
        ].map(card => <div className="card" key={card.label} style={{ display: 'flex', alignItems: 'center', gap: 14, margin: 0, padding: '18px 20px' }}>
          <div style={{ width: 46, height: 46, display: 'grid', placeItems: 'center', borderRadius: 13, background: 'rgba(99,102,241,0.13)', color: card.color, fontSize: 22 }}>{card.icon}</div>
          <div><div style={{ fontSize: 22, fontWeight: 800, color: card.color }}>{card.value}</div><div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{card.label}</div></div>
        </div>)}
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        {(['billing', 'outstanding', 'students'] as const).map(tab => <button key={tab} type="button"
          className={`btn ${hostelTab === tab ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => { setHostelTab(tab); setHistoryModal(false); setHistoryTarget(null); if (tab !== 'outstanding') void load(); }}>
          {tab === 'billing' ? 'Billing' : tab === 'outstanding' ? 'Outstanding' : 'Students'}
        </button>)}
      </div>

      {!historyModal && <div className="card">
        <h3 style={{ margin: '0 0 14px', fontSize: 16 }}>{hostelTab === 'outstanding' ? 'Outstanding Students' : hostelTab === 'billing' ? 'Monthly Billing' : 'Students'}</h3>
        <div className="search-bar" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div className="search-input-wrap" style={{ flex: 1, minWidth: 220, maxWidth: 460 }}>
            <FiSearch className="search-icon" />
            <input className="form-control search-input" placeholder="Search name / ID / mobile" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <button type="button" className="btn btn-secondary" onClick={() => void load()} disabled={loading}>
            <FiRefreshCw style={{ marginRight: 6 }} /> {loading ? 'Refreshing...' : 'Refresh'}
          </button>
          {hostelTab === 'billing' && <button type="button" className="btn btn-secondary" onClick={() => { setSelectedBillPrintIds([]); setBillPrintOpen(true); }} disabled={!raisedBillStudents.length}>
            <FiPrinter style={{ marginRight: 6 }} /> Print Bills
          </button>}
        </div>

        {hostelTab === 'billing' && !loading && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 14, alignItems: 'end', padding: 16, margin: '16px 0', border: '1px solid var(--border-color, rgba(148,163,184,0.18))', borderRadius: 14, background: 'rgba(99,102,241,0.045)' }}>
          <label style={{ display: 'grid', gap: 7, fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>Academic Year
            <select className="form-control" value={billingYearFilter} onChange={e => { setBillingYearFilter(e.target.value); setBillingStudentId(''); setBillingFees({ hostel_fee: '', mess_fee: '' }); }}>
              <option value="all">All Years</option><option value="1st Year">1st Year</option><option value="2nd Year">2nd Year</option>
            </select>
          </label>
          <label style={{ display: 'grid', gap: 7, fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>Student
            <select className="form-control" value={billingStudentId} onChange={e => {
              const nextStudent = students.find(s => String(s.hostel_record_id) === e.target.value);
              setBillingStudentId(e.target.value);
              setBillingFees({ hostel_fee: '', mess_fee: '' });
              const joinedMonth = nextStudent?.joining_date?.slice(0, 7);
              if (joinedMonth && periodMonth < joinedMonth) setPeriodMonth(joinedMonth);
            }}>
              <option value="">All students</option>
              {billingYearStudents.map(s => <option key={s.hostel_record_id} value={s.hostel_record_id}>{s.full_name} ({s.student_code})</option>)}
            </select>
          </label>
          <label style={{ display: 'grid', gap: 7, fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>Raise bill for
            <select className="form-control" value={periodMonth} onChange={e => setPeriodMonth(e.target.value)} disabled={!billingMonthOptions.length}>
              {billingMonthOptions.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
            </select>
          </label>
          <label style={{ display: 'grid', gap: 7, fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>Hostel ₹
            <input className="form-control" type="number" min="0" step="any" placeholder="0" value={billingFees.hostel_fee} onChange={e => setBillingFees(v => ({ ...v, hostel_fee: e.target.value }))} />
          </label>
          <label style={{ display: 'grid', gap: 7, fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>Mess ₹
            <input className="form-control" type="number" min="0" step="any" placeholder="0" value={billingFees.mess_fee} onChange={e => setBillingFees(v => ({ ...v, mess_fee: e.target.value }))} />
          </label>
          <button type="button" className="btn btn-primary" style={{ minHeight: 42, whiteSpace: 'nowrap' }} onClick={submitSelectedBill} disabled={!billingStudent || !billingStudent.has_fee_schedule || !billingMonthOptions.includes(periodMonth)}>
            Raise Bill
          </button>
        </div>}

        {loading ? <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>Loading students...</div> : (hostelTab === 'billing' ? billingVisibleStudents : students.filter(st => hostelTab !== 'outstanding' || st.pending_balance > 0)).length === 0 ? (
          <div className="empty-state"><div className="empty-state-icon">🏠</div><h3>{hostelTab === 'outstanding' ? 'No Outstanding Fees for this month' : 'No Hostel Students'}</h3><p>Students whose Accommodation Type is set to Hostel will appear here automatically.</p></div>
        ) : (
          <div className="table-container">
            <table>
              <thead><tr><th>Student Name</th><th>Student ID</th><th>Academic Year</th><th>Hostel Fee</th><th>Mess Fee</th><th>Total Fee</th><th>Paid</th><th>Pending</th><th>{hostelTab === 'billing' ? 'Action' : hostelTab === 'outstanding' ? 'Month Navigation' : 'Action'}</th></tr></thead>
              <tbody>{(hostelTab === 'billing' ? billingVisibleStudents : students.filter(st => hostelTab !== 'outstanding' || st.pending_balance > 0)).map(student => {
                const rowStudent = hostelTab === 'outstanding' ? (outstandingRows[student.hostel_record_id] || student) : student;
                const rowMonth = outstandingMonths[student.hostel_record_id] || periodMonth;
                return (
                <tr key={student.hostel_record_id}>
                  <td><button type="button" onClick={() => void openHistory(student)} style={{ padding: 0, border: 0, background: 'transparent', color: 'var(--text-primary)', fontWeight: 700, cursor: 'pointer' }}>{student.full_name}</button></td>
                  <td>{student.student_code || '—'}</td>
                  <td><span style={{ display: 'inline-block', padding: '4px 10px', borderRadius: 16, background: 'rgba(99,102,241,0.12)', color: 'var(--accent)', fontSize: 12, fontWeight: 700 }}>{studentAcademicYear(student)}</span></td>
                  <td>{fmt(rowStudent.hostel_fee)}</td><td>{fmt(rowStudent.mess_fee)}</td><td style={{fontWeight:700,color:'var(--accent)'}}>{fmt(rowStudent.total_fee)}</td>
                  <td style={{color:'#10b981',fontWeight:700}}>{fmt(rowStudent.period_paid_amount)}</td><td style={{color:selectedMonthPending(rowStudent)>0?'#ef4444':'var(--text-muted)',fontWeight:700}}>{fmt(selectedMonthPending(rowStudent))}</td>
                  <td>
                    {hostelTab === 'students' && <button type="button" className="btn btn-primary" style={{ padding: '7px 12px', fontSize: 12 }} onClick={() => void openHistory(student)}>View Details</button>}
                    {hostelTab === 'billing' && (!student.has_fee_schedule
                      ? <button type="button" className="btn btn-primary" style={{ padding: '7px 12px', fontSize: 12, whiteSpace: 'nowrap' }} onClick={() => void openEdit(student)}>Create Student</button>
                      : student.total_fee > 0
                        ? (selectedMonthPending(student) > 0
                          ? <button type="button" className="btn btn-primary" style={{ padding: '7px 12px', fontSize: 12 }} onClick={() => navigate(`/payment-receipt?student_id=${student.student_id}&category=hostel&period_id=${student.period_id}`)}>Created</button>
                          : <span style={{ color: '#10b981', fontWeight: 700 }}>✓ Cleared</span>)
                        : <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Not Raised</span>)}
                    {hostelTab === 'outstanding' && <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><button type="button" className="btn btn-secondary" title="Previous month" disabled={student.joining_date ? rowMonth <= monthValue(new Date(`${student.joining_date}T00:00:00`)) : false} onClick={() => void loadOutstandingMonth(student, monthValue(new Date(Number(rowMonth.slice(0,4)), Number(rowMonth.slice(5,7))-2, 1)))} style={{ padding: '6px 12px', minWidth: 38, color: 'var(--text-primary)' }}>←</button><span style={{ fontSize: 11, color: 'var(--text-muted)', minWidth: 92, textAlign: 'center' }}>{monthLabel(rowMonth)}</span><button type="button" className="btn btn-secondary" title="Next month" disabled={rowMonth >= currentMonth} onClick={() => void loadOutstandingMonth(student, monthValue(new Date(Number(rowMonth.slice(0,4)), Number(rowMonth.slice(5,7)), 1)))} style={{ padding: '6px 12px', minWidth: 38, color: 'var(--text-primary)' }}>→</button></div>}
                  </td>
                </tr>
                );
              })}</tbody>
            </table>
          </div>
        )}
      </div>}

      {editModal && editTarget && <div className="modal-overlay"><div className="modal" style={{ maxWidth: 520 }}>
        <div className="modal-header"><h2 className="modal-title">{feeMode === 'revision' ? '✏️ Edit Future Hostel Fees' : '🧾 Create Student Hostel Setup'}</h2><button className="modal-close" onClick={() => setEditModal(false)}><FiX /></button></div>
        <div style={{ marginBottom: 16, padding: '10px 14px', background: 'rgba(99,102,241,0.08)', borderRadius: 8 }}><div style={{ fontWeight: 700 }}>{editTarget.full_name}</div><div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{editTarget.student_code}</div></div>
        <form onSubmit={handleSaveFee}>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 14 }}>{feeMode === 'revision' ? 'Choose the month from which the new monthly rates start. The course end month is fixed and cannot be changed. Paid months remain unchanged.' : 'Confirm the student joining month. Monthly fees remain zero until staff enters the Hostel and Mess amounts and raises a bill.'}</p>
          {feeSaveError && <div role="alert" style={{ padding: '10px 12px', marginBottom: 14, borderRadius: 8, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.35)', color: '#ef4444', fontSize: 13 }}>{feeSaveError}</div>}
          <div className="form-grid">
            <div className="form-group" style={{ gridColumn: feeMode === 'create' ? '1 / -1' : undefined }}><label className="form-label">{feeMode === 'revision' ? 'Fee Increase From (Month) *' : 'Joining Month *'}</label><input type="month" className="form-control" min={feeMode === 'revision' && editTarget?.period_from ? editTarget.period_from.slice(0, 7) : editTarget?.joining_date ? editTarget.joining_date.slice(0, 7) : '2025-01'} max={feeMode === 'create' ? currentMonth : (feeForm.end_date || '2030-12')} value={feeForm.start_date} onChange={e => setFeeForm(f => ({ ...f, start_date: e.target.value }))} required /></div>
            {feeMode === 'revision' && <><div className="form-group"><label className="form-label">Course End Month (exclusive) *</label><input type="month" className="form-control" min={feeForm.start_date || '2025-01'} max="2030-12" value={feeForm.end_date} onChange={e => setFeeForm(f => ({ ...f, end_date: e.target.value }))} disabled required /></div><div className="form-group"><label className="form-label">Hostel Fee (₹ / month)</label><input type="number" className="form-control" min="0" step="any" value={feeForm.hostel_fee} onChange={e => setFeeForm(f => ({ ...f, hostel_fee: e.target.value }))} required /></div><div className="form-group"><label className="form-label">Mess Fee (₹ / month)</label><input type="number" className="form-control" min="0" step="any" value={feeForm.mess_fee} onChange={e => setFeeForm(f => ({ ...f, mess_fee: e.target.value }))} required /></div><div className="form-group" style={{ gridColumn: '1 / -1' }}><label className="form-label">Notes</label><textarea className="form-control" rows={2} value={feeForm.notes} onChange={e => setFeeForm(f => ({ ...f, notes: e.target.value }))} /></div></>}
          </div>
          {feeMode === 'create' && <div style={{ padding: '12px 14px', background: 'rgba(16,185,129,0.07)', borderRadius: 8, marginBottom: 16, fontSize: 13 }}>After creating the student setup, the student will show as Not Raised. Zero-value monthly rows will be prepared from the Joining Month through {monthLabel(currentMonth)}. Add fees later in Billing using Raise Bill.</div>}
          {feeMode === 'revision' && <div style={{ padding: '12px 14px', background: 'rgba(16,185,129,0.07)', borderRadius: 8, marginBottom: 16, fontSize: 13 }}>Monthly Total: <strong>{fmt(previewTotal)}</strong> · Updated range total: <strong>{fmt(previewRangeTotal)}</strong></div>}
          <div className="form-actions"><button type="submit" className="btn btn-primary" disabled={savingFee}>{savingFee ? 'Saving...' : feeMode === 'revision' ? 'Update Schedule' : 'Create Schedule'}</button><button type="button" className="btn btn-secondary" onClick={() => setEditModal(false)}>Cancel</button></div>
        </form>
      </div></div>}

      {payModal && payTarget && <div className="modal-overlay"><div className="modal" style={{ maxWidth: 460 }}>
        <div className="modal-header"><h2 className="modal-title">💵 Add Payment</h2><button className="modal-close" onClick={() => setPayModal(false)}><FiX /></button></div>
        <div style={{ marginBottom: 16, padding: '12px 14px', background: 'rgba(16,185,129,0.07)', borderRadius: 8 }}><div style={{ fontWeight: 700, marginBottom: 6 }}>{payTarget.full_name} — {payTarget.student_code}</div><div style={{ fontSize: 12, display: 'flex', gap: 16, flexWrap: 'wrap' }}><span>Period: <strong>{displayDate(payTarget.period_from)} - {displayDate(payTarget.period_to)}</strong></span><span>Total: <strong>{fmt(payTarget.total_fee)}</strong></span><span>Paid: <strong style={{ color: '#10b981' }}>{fmt(payTarget.period_paid_amount)}</strong></span><span>Pending: <strong style={{ color: Math.max(0, payTarget.total_fee - payTarget.discount - payTarget.period_paid_amount) > 0 ? '#ef4444' : '#10b981' }}>{fmt(Math.max(0, payTarget.total_fee - payTarget.discount - payTarget.period_paid_amount))}</strong></span></div></div>
        <form onSubmit={handleSavePay}><div className="form-grid">
          <div className="form-group"><label className="form-label">Amount (₹) *</label><input type="number" className="form-control" min="1" step="any" value={payForm.amount} onChange={e => setPayForm(f => ({ ...f, amount: e.target.value }))} required /></div>
          <div className="form-group"><label className="form-label">Payment Date *</label><input type="date" className="form-control" value={payForm.payment_date} max={localISO(new Date())} onChange={e => setPayForm(f => ({ ...f, payment_date: e.target.value }))} required /></div>
          <div className="form-group"><label className="form-label">Payment Method</label><select className="form-control" value={payForm.payment_method} onChange={e => setPayForm(f => ({ ...f, payment_method: e.target.value }))}><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank_transfer">Bank Transfer</option><option value="cheque">Cheque</option></select></div>
          <div className="form-group"><label className="form-label">Reference</label><input className="form-control" value={payForm.reference} onChange={e => setPayForm(f => ({ ...f, reference: e.target.value }))} /></div>
          <div className="form-group" style={{ gridColumn: '1 / -1' }}><label className="form-label">Notes</label><textarea className="form-control" rows={2} value={payForm.notes} onChange={e => setPayForm(f => ({ ...f, notes: e.target.value }))} /></div>
        </div><div className="form-actions"><button type="submit" className="btn btn-primary" disabled={savingPay}>{savingPay ? 'Recording...' : 'Record Payment'}</button><button type="button" className="btn btn-secondary" onClick={() => setPayModal(false)}>Cancel</button></div></form>
      </div></div>}

      {discountModal && discountTarget && <div className="modal-overlay" onClick={() => setDiscountModal(false)}><div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 420 }}>
        <div className="modal-header"><h2 className="modal-title">🏷️ Apply Discount</h2><button className="modal-close" onClick={() => setDiscountModal(false)}><FiX /></button></div>
        <div style={{ marginBottom: 16, padding: '12px 14px', background: 'rgba(245,158,11,0.07)', borderRadius: 8 }}><div style={{ fontWeight: 700, marginBottom: 6 }}>{discountTarget.full_name} — {discountTarget.student_code}</div><div style={{ fontSize: 12, display: 'flex', gap: 12, flexWrap: 'wrap' }}><span>Period: <strong>{displayDate(discountTarget.period_from)} - {displayDate(discountTarget.period_to)}</strong></span><span>Actual: <strong>{fmt(discountTarget.total_fee)}</strong></span><span>Discount: <strong style={{ color: '#f59e0b' }}>{fmt(discountTarget.discount)}</strong></span><span>Pending: <strong>{fmt(discountTarget.pending_balance)}</strong></span></div></div>
        <form onSubmit={handleSaveDiscount}><div className="form-group"><label className="form-label">Discount Amount (₹) *</label><input type="number" className="form-control" min="0" step="any" value={discountAmount} onChange={e => setDiscountAmount(e.target.value)} required />{Number(discountAmount) > 0 && <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>Final Fee: <strong style={{ color: 'var(--teal)' }}>{fmt(Math.max(0, discountTarget.total_fee - Number(discountAmount)))}</strong> · Pending: <strong>{fmt(Math.max(0, discountTarget.total_fee - Number(discountAmount) - discountTarget.paid_amount))}</strong></p>}</div><div className="form-actions"><button type="submit" className="btn btn-primary" disabled={savingDiscount}>{savingDiscount ? 'Applying...' : '✓ Apply Discount'}</button><button type="button" className="btn btn-secondary" onClick={() => setDiscountModal(false)}>Cancel</button></div></form>
      </div></div>}

      {historyModal && historyTarget && <div className="card" style={{ marginTop: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
          <h2 style={{ margin: 0, fontSize: 20 }}>📋 {historyTarget.full_name} — Fee &amp; Payment Details</h2>
          <button type="button" className="btn btn-secondary" onClick={() => { setHistoryModal(false); setHistoryTarget(null); }}>← Back to Students</button>
        </div>
        {!loadingHistory && hostelHistory && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12, flexShrink: 0 }}>
          {!hostelHistory.active_schedule && <button className="btn btn-primary" type="button" onClick={startNewScheduleFromHistory}>Create New Fee Schedule</button>}
          {(hostelHistory.active_schedule || hostelHistory.periods.length > 0 || hostelHistory.payments.length > 0 || hostelHistory.revisions.length > 0) && <button className="btn btn-danger" type="button" onClick={deleteFeeSchedule} disabled={deletingHistory}>{deletingHistory ? 'Deleting...' : 'Delete All Fee & Payment History'}</button>}
        </div>}
        <div style={{ marginBottom: 12, padding: '10px 14px', background: 'rgba(99,102,241,0.08)', borderRadius: 8, flexShrink: 0 }}><div style={{ fontWeight: 700 }}>{historyTarget.full_name} — {historyTarget.student_code}</div><div style={{ fontSize: 12, marginTop: 4 }}>Course: <strong>{historyTarget.course_name || '—'}</strong> · Joining: <strong>{displayDate(historyTarget.joining_date)}</strong>{hostelHistory?.active_schedule && <> · Schedule: <strong>{monthLabel(monthValue(new Date(`${hostelHistory.active_schedule.start_date}T00:00:00`)))} – {monthLabel(monthAfterDate(hostelHistory.active_schedule.end_date))}</strong></>} · Fee periods: <strong>{hostelHistory?.summary.months ?? '—'} months</strong></div></div>
        {loadingHistory ? <div style={{ padding: 30, textAlign: 'center', color: 'var(--text-muted)' }}>Loading complete history...</div> : !hostelHistory ? <div className="empty-state" style={{ padding: 30 }}>History could not be loaded.</div> : <div style={{ minHeight: 0, paddingRight: 4 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 16 }}>
            {[{ label: 'Total Scheduled Fee', value: fmt(hostelHistory.summary.total_fee), color: '#f59e0b' }, { label: 'Total Paid', value: fmt(hostelHistory.summary.total_paid), color: '#10b981' }, { label: 'Remaining Balance', value: fmt(hostelHistory.summary.total_pending), color: hostelHistory.summary.total_pending > 0 ? '#ef4444' : '#10b981' }].map(card => <div key={card.label} style={{ padding: '12px 14px', borderRadius: 8, background: 'var(--bg-secondary, rgba(255,255,255,0.04))', border: '1px solid var(--border-light)' }}><div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 5 }}>{card.label}</div><div style={{ fontSize: 18, fontWeight: 800, color: card.color }}>{card.value}</div></div>)}
          </div>
          <h3 style={{ fontSize: 14, margin: '4px 0 8px' }}>Monthly Fee Schedule</h3>
          {hostelHistory.periods.length === 0 ? <div className="empty-state" style={{ padding: 18 }}>No fee periods saved yet.</div> : <div className="table-container" style={{ maxHeight: 280, overflow: 'auto', marginBottom: 18 }}><table><thead><tr><th>Month / Period</th><th>Hostel</th><th>Mess</th><th>Total Fee</th><th>Paid</th><th>Pending</th><th>Status</th><th>Action</th></tr></thead><tbody>{hostelHistory.periods.map(period => { const month = monthLabel(monthValue(new Date(`${period.period_from}T00:00:00`))); const billedAmount = Math.max(0, period.total_fee - period.discount); const cleared = billedAmount > 0 && period.pending_balance <= 0; const notBilled = billedAmount <= 0; const deleted = Boolean(period.is_deleted); return <tr key={period.period_id} style={deleted ? { opacity: 0.72 } : undefined}><td><strong>{month}</strong><div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{displayDate(period.period_from)} – {displayDate(period.period_to)}</div></td><td>{fmt(deleted ? 0 : period.hostel_fee)}</td><td>{fmt(deleted ? 0 : period.mess_fee)}</td><td style={{ fontWeight: 700 }}>{fmt(deleted ? 0 : Math.max(0, period.total_fee - period.discount))}</td><td style={{ color: '#10b981', fontWeight: 700 }}>{fmt(deleted ? 0 : period.paid_amount)}</td><td style={{ color: !deleted && period.pending_balance > 0 ? '#ef4444' : '#10b981', fontWeight: 700 }}>{fmt(deleted ? 0 : period.pending_balance)}</td><td><span style={{ color: deleted || notBilled ? '#94a3b8' : cleared ? '#10b981' : period.paid_amount > 0 ? '#f59e0b' : '#ef4444', fontSize: 11, fontWeight: 700 }}>{deleted ? 'DELETED' : notBilled ? 'NOT BILLED' : cleared ? 'PAID' : period.paid_amount > 0 ? 'PARTIAL' : 'PENDING'}</span></td><td>{deleted ? <button type="button" className="btn btn-primary" style={{ padding: '5px 8px', fontSize: 11 }} disabled={savingMonthlyAction} onClick={() => restoreMonthlyFee(period)}><FiPlus /> Add New</button> : <button type="button" className="btn btn-danger" style={{ padding: '5px 8px', fontSize: 11 }} disabled={savingMonthlyAction} title={`Delete ${month}`} onClick={() => deleteMonthlyFee(period)}><FiTrash2 /></button>}</td></tr>; })}</tbody></table></div>}
          <h3 style={{ fontSize: 14, margin: '4px 0 8px' }}>Fee Change History</h3>
          {hostelHistory.revisions.length === 0 ? <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '8px 0 14px' }}>No fee revisions recorded by the new history tracker yet. Existing monthly rates remain visible above.</div> : <div className="table-container" style={{ maxHeight: 180, overflow: 'auto', marginBottom: 18 }}><table><thead><tr><th>Effective From</th><th>Effective To</th><th>Previous Monthly Total</th><th>New Monthly Total</th><th>Changed By</th><th>Notes</th></tr></thead><tbody>{hostelHistory.revisions.map(rev => <tr key={rev.id}><td>{displayDate(rev.effective_from)}</td><td>{displayDate(rev.effective_to)}</td><td>{rev.previous_hostel_fee == null || rev.previous_mess_fee == null ? '—' : fmt(rev.previous_hostel_fee + rev.previous_mess_fee)}</td><td style={{ color: '#f59e0b', fontWeight: 700 }}>{fmt(rev.new_hostel_fee + rev.new_mess_fee)}</td><td>{rev.changed_by_name || '—'}</td><td>{rev.notes || '—'}</td></tr>)}</tbody></table></div>}
          <h3 style={{ fontSize: 14, margin: '4px 0 8px' }}>Payment Transactions</h3>
          {hostelHistory.payments.length === 0 ? <div className="empty-state" style={{ padding: 18 }}>No payments recorded for this student yet.</div> : <div className="table-container" style={{ maxHeight: 200, overflow: 'auto', marginBottom: 12 }}><table><thead><tr><th>Payment Date</th><th>Fee Month</th><th>Amount</th><th>Method</th><th>Reference</th><th>Recorded By</th></tr></thead><tbody>{hostelHistory.payments.map(payment => <tr key={payment.id}><td>{displayDate(payment.payment_date)}</td><td>{payment.period_from ? monthLabel(monthValue(new Date(`${payment.period_from}T00:00:00`))) : '—'}</td><td style={{ fontWeight: 700, color: '#10b981' }}>{fmt(payment.amount)}</td><td>{payment.payment_method}</td><td>{payment.reference || '—'}</td><td>{payment.recorded_by_name || '—'}</td></tr>)}</tbody></table></div>}
        </div>}
      </div>}

      {staffSettingsOpen && <div className="modal-overlay" onClick={() => setStaffSettingsOpen(false)}><div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 480 }}><div className="modal-header"><h2 className="modal-title">Senior Staff Settings</h2><button className="modal-close" onClick={() => setStaffSettingsOpen(false)}><FiX /></button></div><p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Add one senior staff name per line. These names appear in the receipt’s Handover By dropdown.</p><textarea className="form-control" rows={5} value={staffDraft} onChange={e => setStaffDraft(e.target.value)} placeholder="Senior staff name 1\nSenior staff name 2" /><div className="form-actions"><button className="btn btn-primary" onClick={saveSeniorStaff}>Save Staff</button><button className="btn btn-secondary" onClick={() => setStaffSettingsOpen(false)}>Cancel</button></div></div></div>}

      {billPrintOpen && <div className="modal-overlay" onClick={() => setBillPrintOpen(false)}><div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 620, width: 'min(620px, 94vw)' }}>
        <div className="modal-header"><h2 className="modal-title"><FiPrinter style={{ marginRight: 8 }} /> Print Hostel Bills</h2><button className="modal-close" onClick={() => setBillPrintOpen(false)}><FiX /></button></div>
        <p style={{ color: 'var(--text-muted)', fontSize: 13, margin: '0 0 14px' }}>Select the students whose {monthLabel(periodMonth)} bill has already been raised. Only raised bills are listed here.</p>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 12 }}>
          <strong>{monthLabel(periodMonth)} · {raisedBillStudents.length} raised bill(s)</strong>
          <button type="button" className="btn btn-secondary" style={{ padding: '6px 10px', fontSize: 12 }} onClick={() => setSelectedBillPrintIds(selectedBillPrintIds.length === raisedBillStudents.length ? [] : raisedBillStudents.map(s => s.hostel_record_id))}>{selectedBillPrintIds.length === raisedBillStudents.length ? 'Clear All' : 'Select All'}</button>
        </div>
        {raisedBillStudents.length === 0 ? <div className="empty-state">No raised bills available for this month.</div> : <div style={{ maxHeight: 340, overflowY: 'auto', border: '1px solid var(--border-color)', borderRadius: 10 }}>
          {raisedBillStudents.map(student => <label key={student.hostel_record_id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderBottom: '1px solid var(--border-color)', cursor: 'pointer' }}>
            <input type="checkbox" checked={selectedBillPrintIds.includes(student.hostel_record_id)} onChange={e => setSelectedBillPrintIds(ids => e.target.checked ? [...ids, student.hostel_record_id] : ids.filter(id => id !== student.hostel_record_id))} />
            <span style={{ flex: 1 }}><strong>{student.full_name}</strong><small style={{ display: 'block', color: 'var(--text-muted)' }}>{student.student_code}</small></span>
            <strong>{fmt(student.total_fee)}</strong>
          </label>)}
        </div>}
        <div className="form-actions"><button type="button" className="btn btn-primary" disabled={!selectedBillPrintStudents.length} onClick={printHostelBills}><FiPrinter style={{ marginRight: 6 }} /> Print Selected ({selectedBillPrintStudents.length})</button><button type="button" className="btn btn-secondary" onClick={() => setBillPrintOpen(false)}>Cancel</button></div>
      </div></div>}

      <div id="hostel-bill-print-root" aria-hidden="true">
        {selectedBillPrintStudents.map(student => {
          const total = Math.max(0, student.total_fee - student.discount);
          const paid = student.period_paid_amount;
          const due = Math.max(0, total - paid);
          const billNo = `HB-${student.period_id}-${student.student_code || student.student_id}`;
          return <section className="hostel-bill-print-page" key={student.hostel_record_id}>
            <h1>HOSTEL BILL</h1><hr />
            <div className="hostel-bill-print-grid">
              <span>Bill No.</span><strong>{billNo}</strong>
              <span>Bill Date</span><strong>{displayDate(localISO(new Date()))}</strong>
              <span>Reg. No.</span><strong>{student.student_code}</strong>
              <span>Student Name</span><strong>{student.full_name}</strong>
              <span>Year</span><strong>{studentAcademicYear(student)}</strong>
              <span>Fee Type</span><strong>Hostel / Mess Fee</strong>
              <span>Bill Month</span><strong>{monthLabel(periodMonth)}</strong>
            </div>
            <hr />
            <div className="hostel-bill-print-line"><span>Hostel Fee</span><strong>{fmt(student.hostel_fee)}.00</strong></div>
            <div className="hostel-bill-print-line"><span>Mess Fee</span><strong>{fmt(student.mess_fee)}.00</strong></div>
            <div className="hostel-bill-print-line hostel-bill-print-total"><span>Bill Amount</span><strong>{fmt(total)}.00</strong></div>
            <div className="hostel-bill-print-line"><span>Total Paid</span><strong>{fmt(paid)}.00</strong></div>
            <div className="hostel-bill-print-line"><span>Balance Due</span><strong>{fmt(due)}.00</strong></div>
            <hr />
            <div className="hostel-bill-print-line"><strong>Total Outstanding</strong><strong>{fmt(student.pending_balance)}.00</strong></div>
            <hr /><footer>Computer generated bill<br />Thank you</footer>
          </section>;
        })}
      </div>
      <style>{`#hostel-bill-print-root{display:none}
@media print{
  /* RP3200 Plus: one compact portrait thermal page per selected bill */
  @page{size:80mm auto!important;margin:0!important}
  html,body{display:block!important;width:80mm!important;height:auto!important;min-height:0!important;margin:0!important;padding:0!important;background:#fff!important;overflow:visible!important}
  body *{visibility:hidden!important}
  #hostel-bill-print-root,#hostel-bill-print-root *{visibility:visible!important}
  #hostel-bill-print-root{display:block!important;position:absolute!important;left:0!important;top:0!important;width:80mm!important;margin:0!important;padding:0!important;background:#fff!important;color:#111!important}
  .hostel-bill-print-page{display:block!important;box-sizing:border-box!important;width:80mm!important;height:auto!important;min-height:0!important;margin:0!important;padding:2.5mm 4mm!important;overflow:hidden!important;background:#fff!important;color:#111!important;font:12px/1.2 Arial,Helvetica,sans-serif!important;break-inside:avoid!important;page-break-inside:avoid!important;break-after:page!important;page-break-after:always!important}
  .hostel-bill-print-page:last-child{break-after:auto!important;page-break-after:auto!important}
  .hostel-bill-print-page h1{text-align:center;font-size:13px;line-height:1.2;letter-spacing:.2px;margin:0 0 3px;font-weight:700}
  .hostel-bill-print-page hr{border:0;border-top:1px dashed #333;margin:3px 0}
  .hostel-bill-print-grid{display:grid;grid-template-columns:38% minmax(0,62%);gap:2px 4px;padding:2px 0 3px;font-size:12px;line-height:1.2}
  .hostel-bill-print-grid span{overflow-wrap:anywhere}
  .hostel-bill-print-grid strong{text-align:right;overflow-wrap:anywhere}
  .hostel-bill-print-line{display:flex;justify-content:space-between;align-items:flex-start;gap:5px;padding:2px 0;font-size:12px;line-height:1.2}
  .hostel-bill-print-line strong{text-align:right;font-weight:700}
  .hostel-bill-print-total{font-size:13px;font-weight:800;margin-top:1px}
  .hostel-bill-print-page footer{text-align:center;line-height:1.2;margin-top:3px;font-size:9px}
  .hostel-bill-print-page strong{font-weight:700}
}`}</style>

      {receiptTarget && <div className="modal-overlay receipt-overlay" onClick={() => setReceiptTarget(null)}><style>{`@media print { @page{size:80mm auto;margin:0} html,body{width:80mm!important;height:auto!important;min-height:0!important;margin:0!important;padding:0!important} body * { visibility: hidden !important; } #hostel-receipt-print, #hostel-receipt-print * { visibility: visible !important; } #hostel-receipt-print { position: fixed; left: 0; top: 0; width: 100%; max-width: none !important; margin: 0 !important; box-sizing: border-box; } .no-print { display: none !important; } }`}</style><div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 860, width: 'min(860px, 96vw)', maxHeight: '94vh', overflowY: 'auto' }}><div className="modal-header no-print"><h2 className="modal-title">Receipt Preview</h2><button className="modal-close" onClick={() => setReceiptTarget(null)}><FiX /></button></div><div id="hostel-receipt-print" className="receipt" style={{ border: '3px double #283c75', padding: 28, minHeight: 390, background: '#fff', color: '#172554', fontFamily: 'Georgia, serif', maxWidth: 800, margin: '0 auto' }}><div style={{ textAlign: 'center', fontSize: 30, fontWeight: 800, letterSpacing: 1 }}>NALAM TRUST</div><div style={{ textAlign: 'center', margin: '8px auto 24px', background: '#283c75', color: '#fff', width: 'max-content', padding: '5px 18px', fontWeight: 700 }}>RECEIPT</div><div style={{ textAlign: 'right', marginBottom: 20 }}>Date: {displayDate(receiptPaymentDate)}</div><div style={{ borderBottom: '1px dotted #333', padding: '14px 0' }}>Received with thanks from M/s. <strong>{receiptTarget.full_name}</strong></div><div style={{ borderBottom: '1px dotted #333', padding: '14px 0' }}>a sum of Rupees <strong>{fmt(receiptAmount)}</strong></div><div style={{ borderBottom: '1px dotted #333', padding: '14px 0' }}>towards <strong>Hostel &amp; Mess Fees — {monthLabel(periodMonth)}</strong></div><div style={{ marginTop: 26, display: 'flex', justifyContent: 'space-between', alignItems: 'end' }}><div style={{ border: '1px solid #283c75', padding: 12, fontSize: 22, fontWeight: 800, minWidth: 160 }}>{fmt(receiptAmount)}</div><div style={{ textAlign: 'right' }}>For NALAM TRUST<br/><br/><strong>Handover By: {receiptStaff || '________________'}</strong><br/><small>Trustee / Managing Trustee</small></div></div></div><div className="form-actions no-print" style={{ justifyContent: 'flex-end' }}><label style={{ marginRight: 'auto', minWidth: 220 }}>Payment Date<input type="date" className="form-control" value={receiptPaymentDate} onChange={e => setReceiptPaymentDate(e.target.value)} /></label><label style={{ minWidth: 220 }}>Handover By<select className="form-control" value={receiptStaff} onChange={e => setReceiptStaff(e.target.value)}><option value="">Select Senior Staff</option>{seniorStaff.map(name => <option key={name} value={name}>{name}</option>)}</select></label><button className="btn btn-secondary" onClick={downloadReceipt}><FiDownload style={{ marginRight: 5 }} />Download</button><button className="btn btn-primary" onClick={printReceipt}><FiPrinter style={{ marginRight: 5 }} />Print</button></div></div></div>}

    </div>
  );
};

export default HostelList;





// import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
// import { FiEdit2, FiDollarSign, FiX, FiSearch, FiClock, FiCalendar, FiRefreshCw, FiTrash2, FiPlus, FiPrinter, FiDownload, FiSettings, FiCheck, FiHome, FiCreditCard, FiCheckCircle } from 'react-icons/fi';
// import { toast } from 'react-toastify';
// import api from '../../api/axios';
// import { useNavigate } from 'react-router-dom';

// interface HostelStudent {
//   hostel_record_id: number;~
//   has_fee_schedule: boolean;
//   student_id: number;
//   student_code: string;
//   full_name: string;
//   mobile: string;
//   course_name: string | null;
//   batch_name: string | null;
//   period_id: number | null;
//   period_from: string | null;
//   period_to: string | null;
//   hostel_fee: number;
//   mess_fee: number;
//   total_fee: number;
//   cumulative_total_fee: number;
//   discount: number;
//   paid_amount: number;
//   period_paid_amount: number;
//   period_last_payment_date: string | null;
//   period_last_payment_amount: number;
//   pending_balance: number;
//   notes: string | null;
//   joining_date: string | null;
//   course_duration: string | null;
// }

// interface HostelPayment {
//   id: number;
//   amount: number;
//   payment_date: string;
//   payment_method: string;
//   reference: string | null;
//   notes: string | null;
//   recorded_by_name: string | null;
//   created_at: string;
// }

// interface HostelFeePeriod {
//   period_id: number;
//   period_from: string;
//   period_to: string;
//   hostel_fee: number;
//   mess_fee: number;
//   total_fee: number;
//   discount: number;
//   paid_amount: number;
//   pending_balance: number;
//   payment_count: number;
//   is_deleted?: boolean;
// }

// interface HostelFeeRevision {
//   id: number;
//   effective_from: string;
//   effective_to: string;
//   previous_hostel_fee: number | null;
//   previous_mess_fee: number | null;
//   new_hostel_fee: number;
//   new_mess_fee: number;
//   notes: string | null;
//   created_at: string;
//   changed_by_name: string | null;
// }

// interface HostelHistory {
//   active_schedule: { id: number; start_date: string; end_date: string; created_at: string } | null;
//   summary: { months: number; total_fee: number; total_paid: number; total_pending: number };
//   periods: HostelFeePeriod[];
//   payments: (HostelPayment & { period_id: number | null; period_from: string | null; period_to: string | null })[];
//   revisions: HostelFeeRevision[];
// }

// const toNum = (v: unknown): number => {
//   const n = parseFloat(String(v ?? '0'));
//   return Number.isNaN(n) ? 0 : n;
// };

// const fmt = (v: unknown): string =>
//   '₹' + toNum(v).toLocaleString('en-IN', { minimumFractionDigits: 0 });
// const selectedMonthPending = (student: HostelStudent) => Math.max(0, student.total_fee - student.discount - student.period_paid_amount);

// const localISO = (d: Date): string => {
//   const y = d.getFullYear();
//   const m = String(d.getMonth() + 1).padStart(2, '0');
//   const day = String(d.getDate()).padStart(2, '0');
//   return `${y}-${m}-${day}`;
// };

// const monthValue = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
// const monthStartFor = (value: string) => `${value}-01`;
// const monthEndFor = (value: string) => {
//   const [year, month] = value.split('-').map(Number);
//   const lastDay = new Date(year, month, 0).getDate();
//   return `${value}-${String(lastDay).padStart(2, '0')}`;
// };
// const monthLabel = (value: string) => {
//   const [year, month] = value.split('-').map(Number);
//   if (!year || !month) return value;
//   return new Date(year, month - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
// };
// const academicStartYear = (d = new Date()) => d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
// const academicYearOptions = () => {
//   const current = academicStartYear();
//   return Array.from({ length: Math.max(3, current - 2025 + 2) }, (_, i) => 2025 + i);
// };
// const academicYearLabel = (startYear: number) => `${startYear}-${startYear + 1}`;
// const monthsForAcademicYear = (startYear: number) => Array.from({ length: 12 }, (_, i) => {
//   const monthDate = new Date(startYear, 3 + i, 1);
//   return monthValue(monthDate);
// });
// const monthOptions = () => academicYearOptions().flatMap(year => monthsForAcademicYear(year));
// const studentAcademicYear = (student: HostelStudent): string => {
//   // Derive the year from the existing batch range (e.g. 2025-2027).
//   const batch = String(student.batch_name || '').match(/(20\d{2})\s*[-–/]\s*(20\d{2})/);
//   const startYear = batch ? Number(batch[1]) : (student.joining_date ? Number(student.joining_date.slice(0, 4)) : NaN);
//   if (!Number.isFinite(startYear)) return '—';
//   const now = new Date();
//   const currentAcademicYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
//   const year = currentAcademicYear - startYear + 1;
//   return year >= 1 ? `${year}${year === 1 ? 'st' : year === 2 ? 'nd' : year === 3 ? 'rd' : 'th'} Year` : '—';
// };
// const courseMonths = (value: string | null) => {
//   const match = String(value || '').toLowerCase().match(/(\d+(?:\.\d+)?)\s*(year|yr|month|mo)/);
//   if (!match) return 12;
//   const amount = Number(match[1]);
//   return Number.isFinite(amount) && amount > 0 ? (/year|yr/.test(match[2]) ? Math.round(amount * 12) : Math.round(amount)) : 12;
// };
// const addMonths = (date: string, amount: number) => {
//   const [year, month] = date.slice(0, 10).split('-').map(Number);
//   const d = new Date(year, month - 1 + amount, 1);
//   return localISO(d);
// };
// const monthAfterDate = (date: string) => {
//   const [year, month] = date.slice(0, 7).split('-').map(Number);
//   return monthValue(new Date(year, month, 1));
// };
// const monthDifference = (start: string, endExclusive: string) => {
//   if (!/^\d{4}-\d{2}$/.test(start) || !/^\d{4}-\d{2}$/.test(endExclusive)) return 0;
//   const [sy, sm] = start.split('-').map(Number);
//   const [ey, em] = endExclusive.split('-').map(Number);
//   return Math.max(0, (ey * 12 + em) - (sy * 12 + sm));
// };

// const displayDate = (value: string | null | undefined) => {
//   if (!value) return '—';
//   const [y, m, d] = String(value).slice(0, 10).split('-');
//   return y && m && d ? `${d}-${m}-${y}` : value;
// };

// const parseDDMMYYYY = (value: string): string | null => {
//   const v = value.trim();
//   if (!v) return null;
//   if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
//   const m = v.match(/^(\d{2})[\/\-](\d{2})[\/\-](\d{4})$/);
//   if (!m) return null;
//   const day = Number(m[1]);
//   const month = Number(m[2]);
//   const year = Number(m[3]);
//   const d = new Date(Date.UTC(year, month - 1, day));
//   if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
//   return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
// };

// interface DateFieldProps {
//   value: string;
//   onChange: (value: string) => void;
//   min?: string;
//   max?: string;
//   required?: boolean;
//   label?: string;
// }

// const DateField: React.FC<DateFieldProps> = ({ value, onChange, min, max, required, label }) => {
//   const [text, setText] = useState(displayDate(value));
//   const pickerRef = useRef<HTMLInputElement>(null);

//   useEffect(() => {
//     setText(displayDate(value));
//   }, [value]);

//   const openPicker = () => {
//     const picker = pickerRef.current;
//     if (!picker) return;
//     try {
//       if ('showPicker' in picker) (picker as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
//       else (picker as HTMLInputElement & { click: () => void }).click();
//     } catch {
//       (picker as HTMLInputElement & { click: () => void }).click();
//     }
//   };

//   return (
//     <div className="hostel-date-field">
//       <input
//         type="text"
//         className="form-control"
//         value={text}
//         placeholder="DD/MM/YYYY"
//         inputMode="numeric"
//         aria-label={label || 'Date'}
//         required={required}
//         onChange={e => {
//           const next = e.target.value;
//           setText(next);
//           const iso = parseDDMMYYYY(next);
//           if (iso) onChange(iso);
//         }}
//         onBlur={() => {
//           const iso = parseDDMMYYYY(text);
//           if (iso) {
//             onChange(iso);
//             setText(displayDate(iso));
//           } else {
//             setText(displayDate(value));
//           }
//         }}
//       />
//       <button type="button" className="hostel-date-picker-btn" onClick={openPicker} aria-label={`Open ${label || 'date'} calendar`}>
//         <FiCalendar />
//       </button>
//       <input
//         ref={pickerRef}
//         type="date"
//         value={value || ''}
//         min={min}
//         max={max}
//         tabIndex={-1}
//         aria-hidden="true"
//         onChange={e => onChange(e.target.value)}
//         className="hostel-native-date-picker"
//       />
//     </div>
//   );
// };

// const normalise = (row: Record<string, unknown>): HostelStudent => ({
//   hostel_record_id: toNum(row.hostel_record_id),
//   has_fee_schedule: Boolean(row.has_fee_schedule),
//   student_id: toNum(row.student_id),
//   student_code: String(row.student_code ?? ''),
//   full_name: String(row.full_name ?? ''),
//   mobile: String(row.mobile ?? ''),
//   course_name: row.course_name ? String(row.course_name) : null,
//   batch_name: row.batch_name ? String(row.batch_name) : null,
//   period_id: row.period_id ? toNum(row.period_id) : null,
//   period_from: row.period_from ? String(row.period_from) : null,
//   period_to: row.period_to ? String(row.period_to) : null,
//   hostel_fee: toNum(row.hostel_fee),
//   mess_fee: toNum(row.mess_fee),
//   total_fee: toNum(row.total_fee),
//   cumulative_total_fee: toNum(row.cumulative_total_fee ?? row.total_fee),
//   discount: toNum(row.discount),
//   paid_amount: toNum(row.paid_amount),
//   period_paid_amount: toNum(row.period_paid_amount),
//   period_last_payment_date: row.period_last_payment_date ? String(row.period_last_payment_date).slice(0, 10) : null,
//   period_last_payment_amount: toNum(row.period_last_payment_amount),
//   pending_balance: toNum(row.pending_balance),
//   notes: row.notes ? String(row.notes) : null,
//   joining_date: row.joining_date ? String(row.joining_date).slice(0, 10) : null,
//   course_duration: row.course_duration ? String(row.course_duration) : null,
// });

// const HostelList: React.FC = () => {
//   const navigate = useNavigate();
//   const [students, setStudents] = useState<HostelStudent[]>([]);
//   const [loading, setLoading] = useState(true);
//   const [search, setSearch] = useState('');
//   const [hostelTab, setHostelTab] = useState<'billing' | 'outstanding' | 'students'>('students');
//   const [periodMonth, setPeriodMonth] = useState(monthValue(new Date()));
//   const [billDrafts, setBillDrafts] = useState<Record<number, { hostel_fee: string; mess_fee: string }>>({});
//   const [billingStudentId, setBillingStudentId] = useState('');
//  const [billingYearFilter, setBillingYearFilter] = useState('all');
//   const [billingFees, setBillingFees] = useState({ hostel_fee: '', mess_fee: '' });
//   const [outstandingRows, setOutstandingRows] = useState<Record<number, HostelStudent>>({});
//   const [outstandingMonths, setOutstandingMonths] = useState<Record<number, string>>({});
//   const currentMonth = monthValue(new Date());


//   const periodFrom = monthStartFor(periodMonth);
//   const periodTo = monthEndFor(periodMonth);

//   const [editModal, setEditModal] = useState(false);
//   const [editTarget, setEditTarget] = useState<HostelStudent | null>(null);
//   const [feeForm, setFeeForm] = useState({ hostel_fee: '', mess_fee: '', start_date: '', end_date: '', notes: '' });
//   const [savingFee, setSavingFee] = useState(false);
//   const [feeSaveError, setFeeSaveError] = useState('');
//   const [returnToHistory, setReturnToHistory] = useState(false);
//   const [editPeriodsSnapshot, setEditPeriodsSnapshot] = useState<HostelFeePeriod[]>([]);
//   const [feeMode, setFeeMode] = useState<'create' | 'revision'>('create');

//   const [payModal, setPayModal] = useState(false);
//   const [payTarget, setPayTarget] = useState<HostelStudent | null>(null);
//   const [payForm, setPayForm] = useState({ amount: '', payment_date: localISO(new Date()), payment_method: 'cash', reference: '', notes: '' });
//   const [savingPay, setSavingPay] = useState(false);

//   const [discountModal, setDiscountModal] = useState(false);
//   const [discountTarget, setDiscountTarget] = useState<HostelStudent | null>(null);
//   const [discountAmount, setDiscountAmount] = useState('');
//   const [savingDiscount, setSavingDiscount] = useState(false);

//   const [historyModal, setHistoryModal] = useState(false);
//   const [historyTarget, setHistoryTarget] = useState<HostelStudent | null>(null);
//   const [hostelHistory, setHostelHistory] = useState<HostelHistory | null>(null);
//   const [loadingHistory, setLoadingHistory] = useState(false);
//   const [deletingHistory, setDeletingHistory] = useState(false);
//   const [savingMonthlyAction, setSavingMonthlyAction] = useState(false);
//   const [receiptTarget, setReceiptTarget] = useState<HostelStudent | null>(null);
//   const [receiptPaymentDate, setReceiptPaymentDate] = useState(localISO(new Date()));
//   const [receiptAmount, setReceiptAmount] = useState('');
//   const [receiptStaff, setReceiptStaff] = useState('');
//   const [staffSettingsOpen, setStaffSettingsOpen] = useState(false);
//   const [staffDraft, setStaffDraft] = useState('');
//   const [billPrintOpen, setBillPrintOpen] = useState(false);
//   const [selectedBillPrintIds, setSelectedBillPrintIds] = useState<number[]>([]);
//   const [seniorStaff, setSeniorStaff] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('hostel_senior_staff') || '[]'); } catch { return []; } });



//   const load = useCallback(async () => {
//     try {
//       setLoading(true);
//       const params: Record<string, string> = { period_month: periodMonth };
//       if (search.trim()) params.search = search.trim();
//       const r = await api.get('/hostel', { params });
//       setStudents((r.data.data || []).map((row: Record<string, unknown>) => normalise(row)));
//       setOutstandingRows({});
//       setOutstandingMonths({});
//     } catch {
//       toast.error('Failed to load hostel students');
//     } finally {
//       setLoading(false);
//     }
//   }, [periodMonth, search]);

//   useEffect(() => { load(); }, [load]);

//   const totalStudents = students.length;
//   const totalFee = useMemo(() => students.reduce((s, r) => s + r.cumulative_total_fee, 0), [students]);
//   const tillMonthLabel = useMemo(() => { const [year, month] = periodMonth.split('-').map(Number); return `${new Date(year, month - 1, 1).toLocaleString('en-IN', { month: 'long' })} ${year}`; }, [periodMonth]);
//   const totalPaid = useMemo(() => students.reduce((s, r) => s + r.paid_amount, 0), [students]);
//   const totalPending = useMemo(() => students.reduce((s, r) => s + r.pending_balance, 0), [students]);
//   const billingStudent = billingStudentId ? students.find(s => String(s.hostel_record_id) === billingStudentId) || null : null;
//   const billingVisibleStudents = students.filter(s => (billingYearFilter === 'all' || studentAcademicYear(s) === billingYearFilter) && (!billingStudentId || String(s.hostel_record_id) === billingStudentId));
//   // Only students with an actually raised, non-zero bill for the selected month are printable.
//   const raisedBillStudents = billingVisibleStudents.filter(s => Boolean(s.period_id) && s.total_fee > 0);
//   const selectedBillPrintStudents = raisedBillStudents.filter(s => selectedBillPrintIds.includes(s.hostel_record_id));
//   // The month selector starts at the selected student's joining month. For All Students,
//   // start at the earliest joining month in the currently selected year group.
//   const billingMonthStart = billingStudent?.joining_date
//     ? billingStudent.joining_date.slice(0, 7)
//     : billingYearStudents.map(s => s.joining_date?.slice(0, 7)).filter((v): v is string => Boolean(v)).sort()[0];
//   const billingMonthOptions = monthsFromJoiningToCurrent(billingMonthStart, currentMonth);
//   const submitSelectedBill = () => {
//     const student = billingStudent;
//     if (!student) { toast.error('Select a student first'); return; }
//     if (!student.has_fee_schedule) { toast.info('Create the student hostel setup first'); return; }
//     void raiseMonthlyBill(student);
//   };

//   const openEdit = async (s: HostelStudent) => {
//     setReturnToHistory(false);
//     setFeeSaveError('');
//     setEditTarget(s);
//     {
//       // Re-check the authoritative history before deciding whether this is a new setup.
//       // This prevents an already-created schedule from showing Create Student again.
//       try {
//         const response = await api.get(`/hostel/${s.hostel_record_id}/history`);
//         const data = response.data?.data || {};
//         const schedule = data.active_schedule;
//         const rawPeriods = (data.periods || []) as Record<string, unknown>[];
//         const periods = rawPeriods.map(p => ({
//           period_id: toNum(p.period_id), period_from: String(p.period_from || ''), period_to: String(p.period_to || ''),
//           hostel_fee: toNum(p.hostel_fee), mess_fee: toNum(p.mess_fee), total_fee: toNum(p.total_fee), discount: toNum(p.discount),
//           paid_amount: toNum(p.paid_amount), pending_balance: toNum(p.pending_balance), payment_count: toNum(p.payment_count),
//         } as HostelFeePeriod));
//         setEditPeriodsSnapshot(periods);
//         if (!schedule) {
//           setStudents(previous => previous.map(item => item.hostel_record_id === s.hostel_record_id ? { ...item, has_fee_schedule: false } : item));
//           setEditPeriodsSnapshot([]);
//           toast.info('No active fee schedule exists. Create a new schedule.');
//           setFeeMode('create');
//           const joinDateRaw = String(s.joining_date || periodFrom || localISO(new Date())).slice(0, 10);
//           const joinDate = /^\d{4}-\d{2}-\d{2}$/.test(joinDateRaw) && !Number.isNaN(new Date(`${joinDateRaw}T00:00:00`).getTime()) ? joinDateRaw : localISO(new Date());
//           const joiningMonth = joinDate.slice(0, 7);
//           const endMonth = monthValue(new Date(`${addMonths(joinDate, courseMonths(s.course_duration))}T00:00:00`));
//           setFeeForm({ hostel_fee: '0', mess_fee: '0', start_date: joiningMonth, end_date: monthValue(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1)), notes: '' });
//         } else {
//           setStudents(previous => previous.map(item => item.hostel_record_id === s.hostel_record_id ? { ...item, has_fee_schedule: true } : item));
//           setEditTarget({ ...s, has_fee_schedule: true, period_from: String(schedule.start_date || s.period_from || '') });
//           const startMonth = monthValue(new Date(`${String(schedule.start_date).slice(0, 10)}T00:00:00`));
//           const endMonth = monthAfterDate(String(schedule.end_date)); // fixed exclusive end month
//           const ordered = [...periods].sort((a, b) => String(a.period_from).localeCompare(String(b.period_from)));
//           const firstUnpaid = ordered.find(p => toNum(p.paid_amount) === 0 && toNum(p.pending_balance) > 0);
//           const paid = ordered.filter(p => toNum(p.paid_amount) > 0);
//           const defaultEffective = firstUnpaid
//             ? monthValue(new Date(`${String(firstUnpaid.period_from).slice(0, 10)}T00:00:00`))
//             : paid.length ? monthAfterDate(String(paid[paid.length - 1].period_from)) : startMonth;
//           const effective = defaultEffective < startMonth ? startMonth : defaultEffective >= endMonth ? startMonth : defaultEffective;
//           const currentRate = ordered.find(p => String(p.period_from).slice(0, 7) === effective) || ordered[ordered.length - 1];
//           setFeeMode('revision');
//           setFeeForm({
//             hostel_fee: String(toNum(currentRate?.hostel_fee ?? s.hostel_fee)),
//             mess_fee: String(toNum(currentRate?.mess_fee ?? s.mess_fee)),
//             start_date: effective,
//             end_date: endMonth,
//             notes: '',
//           });
//         }
//       } catch (err: any) {
//         toast.error(err.response?.data?.message || 'Could not load this student fee schedule');
//         return;
//       }
//     }
//     setEditModal(true);
//   };

//   const handleSaveFee = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!editTarget) return;
//     const hf = parseFloat(feeForm.hostel_fee);
//     const mf = parseFloat(feeForm.mess_fee);
//     if (!Number.isFinite(hf) || hf < 0 || !Number.isFinite(mf) || mf < 0) {
//       toast.error('Enter valid hostel and mess fees');
//       return;
//     }
//     const scheduleEnd = feeMode === 'create' ? monthValue(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1)) : feeForm.end_date;
//     if (!/^\d{4}-\d{2}$/.test(feeForm.start_date) || (feeMode === 'revision' && (!/^\d{4}-\d{2}$/.test(scheduleEnd) || feeForm.start_date > scheduleEnd))) {
//       toast.error('Choose a valid start month');
//       return;
//     }
//     if (feeForm.start_date < '2025-01' || scheduleEnd > '2030-12') {
//       toast.error('Fee dates must be between January 2025 and December 2030');
//       return;
//     }
//     setSavingFee(true);
//     setFeeSaveError('');
//     try {
//       const endpoint = feeMode === 'revision'
//         ? `/hostel/${editTarget.hostel_record_id}/revision`
//         : `/hostel/${editTarget.hostel_record_id}`;
//       await api.put(endpoint, {
//         hostel_fee: feeMode === 'create' ? 0 : hf, mess_fee: feeMode === 'create' ? 0 : mf, period_from: `${feeForm.start_date}-01`, period_to: `${scheduleEnd}-01`, notes: feeMode === 'create' ? null : (feeForm.notes || null),
//       });
//       toast.success(feeMode === 'revision' ? 'Future monthly fees updated successfully' : 'Fee schedule created successfully');
//       setEditModal(false);
//       if (returnToHistory) {
//         setReturnToHistory(false);
//         await openHistory(editTarget);
//       }
//       await load();
//     } catch (err: any) {
//       const message = err.response?.data?.message || 'Failed to update fees';
//       setFeeSaveError(message);
//       toast.error(message);
//     } finally { setSavingFee(false); }
//   };

//   const loadOutstandingMonth = async (student: HostelStudent, month: string) => {
//     try {
//       const response = await api.get('/hostel', { params: { period_month: month, search: student.student_code } });
//       const row = (response.data.data || []).map((item: Record<string, unknown>) => normalise(item)).find((item: HostelStudent) => item.hostel_record_id === student.hostel_record_id);
//       if (!row) { toast.info('No hostel month record is available for this student.'); return; }
//       setOutstandingRows(previous => ({ ...previous, [student.hostel_record_id]: row }));
//       setOutstandingMonths(previous => ({ ...previous, [student.hostel_record_id]: month }));
//     } catch (err: any) { toast.error(err.response?.data?.message || 'Unable to load this student month'); }
//   };

//   const raiseMonthlyBill = async (student: HostelStudent) => {
//     const draft = String(billingStudent?.hostel_record_id) === String(student.hostel_record_id)
//       ? billingFees
//       : billDrafts[student.hostel_record_id] || { hostel_fee: '', mess_fee: '' };
//     const hostelFee = Number(draft.hostel_fee || 0), messFee = Number(draft.mess_fee || 0);
//     if (hostelFee < 0 || messFee < 0 || hostelFee + messFee <= 0) { toast.error('Enter Hostel Fee or Mess Fee greater than zero'); return; }
//     try {
//       await api.put(`/hostel/${student.hostel_record_id}/monthly-bill`, { period_month: periodMonth, hostel_fee: hostelFee, mess_fee: messFee });
//       toast.success(`${monthLabel(periodMonth)} bill raised for ${student.full_name}`);
//       await load();
//     } catch (err: any) { toast.error(err.response?.data?.message || 'Failed to raise bill'); }
//   };

//   const openPay = (s: HostelStudent) => {
//     if (!s.period_id) {
//       toast.error('Set the hostel fee period first');
//       return;
//     }
//     setPayTarget(s);
//     setPayForm({ amount: '', payment_date: localISO(new Date()), payment_method: 'cash', reference: '', notes: '' });
//     setPayModal(true);
//   };

//   const handleSavePay = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!payTarget || !payTarget.period_id) return;
//     const amt = parseFloat(payForm.amount);
//     if (!Number.isFinite(amt) || amt <= 0) { toast.error('Enter a valid amount greater than 0'); return; }
//     setSavingPay(true);
//     try {
//       await api.post(`/hostel/${payTarget.hostel_record_id}/payments`, {
//         amount: amt,
//         payment_date: payForm.payment_date,
//         payment_method: payForm.payment_method,
//         reference: payForm.reference || null,
//         notes: payForm.notes || null,
//         period_id: payTarget.period_id,
//       });
//       toast.success('Payment recorded successfully');
//       setPayModal(false);
//       setReceiptTarget(payTarget);
//       setReceiptAmount(String(amt));
//       setReceiptPaymentDate(payForm.payment_date);
//       setReceiptStaff(seniorStaff[0] || '');
//       await load();
//     } catch (err: any) {
//       toast.error(err.response?.data?.message || 'Failed to record payment');
//     } finally { setSavingPay(false); }
//   };

//   const openDiscount = (s: HostelStudent) => {
//     if (!s.period_id) {
//       toast.error('Set the hostel fee period first');
//       return;
//     }
//     setDiscountTarget(s);
//     setDiscountAmount(s.discount ? String(s.discount) : '');
//     setDiscountModal(true);
//   };

//   const handleSaveDiscount = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!discountTarget || !discountTarget.period_id) return;
//     const amt = parseFloat(discountAmount);
//     if (!Number.isFinite(amt) || amt < 0) { toast.error('Enter a valid discount amount'); return; }
//     setSavingDiscount(true);
//     try {
//       await api.post(`/hostel/${discountTarget.hostel_record_id}/discount`, { discount: amt, period_id: discountTarget.period_id });
//       toast.success('Discount applied!');
//       setDiscountModal(false);
//       await load();
//     } catch (err: any) {
//       toast.error(err.response?.data?.message || 'Failed to apply discount');
//     } finally { setSavingDiscount(false); }
//   };

//   const openHistory = async (s: HostelStudent) => {
//     setHistoryTarget(s);
//     setHistoryModal(true);
//     setHostelHistory(null);
//     setLoadingHistory(true);
//     try {
//       const r = await api.get(`/hostel/${s.hostel_record_id}/history`);
//       const data = r.data.data || {};
//       setHostelHistory({
//         active_schedule: data.active_schedule ? {
//           id: toNum(data.active_schedule.id), start_date: String(data.active_schedule.start_date || ''),
//           end_date: String(data.active_schedule.end_date || ''), created_at: String(data.active_schedule.created_at || ''),
//         } : null,
//         summary: {
//           months: toNum(data.summary?.months),
//           total_fee: toNum(data.summary?.total_fee),
//           total_paid: toNum(data.summary?.total_paid),
//           total_pending: toNum(data.summary?.total_pending),
//         },
//         periods: (data.periods || []).map((p: Record<string, unknown>) => ({
//           period_id: toNum(p.period_id), period_from: String(p.period_from || ''), period_to: String(p.period_to || ''),
//           hostel_fee: toNum(p.hostel_fee), mess_fee: toNum(p.mess_fee), total_fee: toNum(p.total_fee),
//           discount: toNum(p.discount), paid_amount: toNum(p.paid_amount), pending_balance: toNum(p.pending_balance),
//           payment_count: toNum(p.payment_count), is_deleted: Boolean(p.is_deleted),
//         })),
//         payments: (data.payments || []).map((p: Record<string, unknown>) => ({
//           id: toNum(p.id), amount: toNum(p.amount), payment_date: String(p.payment_date || ''),
//           payment_method: String(p.payment_method || 'cash'), reference: p.reference ? String(p.reference) : null,
//           notes: p.notes ? String(p.notes) : null, recorded_by_name: p.recorded_by_name ? String(p.recorded_by_name) : null,
//           created_at: String(p.created_at || ''), period_id: p.period_id ? toNum(p.period_id) : null,
//           period_from: p.period_from ? String(p.period_from) : null, period_to: p.period_to ? String(p.period_to) : null,
//         })),
//         revisions: (data.revisions || []).map((r: Record<string, unknown>) => ({
//           id: toNum(r.id), effective_from: String(r.effective_from || ''), effective_to: String(r.effective_to || ''),
//           previous_hostel_fee: r.previous_hostel_fee == null ? null : toNum(r.previous_hostel_fee),
//           previous_mess_fee: r.previous_mess_fee == null ? null : toNum(r.previous_mess_fee),
//           new_hostel_fee: toNum(r.new_hostel_fee), new_mess_fee: toNum(r.new_mess_fee),
//           notes: r.notes ? String(r.notes) : null, created_at: String(r.created_at || ''),
//           changed_by_name: r.changed_by_name ? String(r.changed_by_name) : null,
//         })),
//       });
//     } catch (err: any) {
//       toast.error(err.response?.data?.message || 'Failed to load hostel fee history');
//     } finally { setLoadingHistory(false); }
//   };


//   const startRevision = () => {
//     if (!historyTarget || !hostelHistory) return;
//     const periods = hostelHistory.periods;
//     if (!periods.length && !hostelHistory.active_schedule) {
//       toast.info('Create a fee schedule first.');
//       return;
//     }
//     const lastPeriod = periods[periods.length - 1];
//     const fixedEndMonth = monthAfterDate(hostelHistory.active_schedule?.end_date || lastPeriod?.period_to || '');
//     const scheduleStartMonth = hostelHistory.active_schedule?.start_date
//       ? monthValue(new Date(`${hostelHistory.active_schedule.start_date}T00:00:00`))
//       : periods[0]?.period_from
//         ? monthValue(new Date(`${periods[0].period_from}T00:00:00`))
//         : periodMonth;
//     const paidPeriods = periods.filter(p => p.paid_amount > 0).sort((a, b) => a.period_from.localeCompare(b.period_from));
//     const lastPaid = paidPeriods[paidPeriods.length - 1];
//     const nextMonthAfterLastPaid = (value: string) => {
//       const date = new Date(`${value}T00:00:00`);
//       date.setMonth(date.getMonth() + 1, 1);
//       return monthStartFor(monthValue(date));
//     };
//     const firstUnpaid = periods.find(p => p.pending_balance > 0 && p.paid_amount === 0);
//     const effective = lastPaid ? nextMonthAfterLastPaid(lastPaid.period_from) : (firstUnpaid?.period_from || `${scheduleStartMonth}-01`);
//     if (monthValue(new Date(`${effective}T00:00:00`)) >= fixedEndMonth) {
//       toast.info('There are no future months left to revise in this fee schedule.');
//       return;
//     }
//     setEditTarget({ ...historyTarget, period_from: hostelHistory.active_schedule?.start_date || historyTarget.period_from });
//     setEditPeriodsSnapshot(periods);
//     setReturnToHistory(true);
//     setHistoryModal(false);
//     setFeeMode('revision');
//     setFeeSaveError('');
//     setFeeForm({
//       hostel_fee: String(lastPeriod?.hostel_fee ?? historyTarget.hostel_fee ?? 0),
//       mess_fee: String(lastPeriod?.mess_fee ?? historyTarget.mess_fee ?? 0),
//       start_date: monthValue(new Date(`${effective}T00:00:00`)),
//       end_date: fixedEndMonth,
//       notes: '',
//     });
//     setEditModal(true);
//   };

//   const startNewScheduleFromHistory = () => {
//     if (!historyTarget) return;
//     setReturnToHistory(false);
//     setEditPeriodsSnapshot([]);
//     const joiningDate = historyTarget.joining_date || periodFrom;
//     const courseEnd = addMonths(joiningDate, courseMonths(historyTarget.course_duration));
//     const lastPeriod = hostelHistory?.periods[hostelHistory.periods.length - 1];
//     setEditTarget({ ...historyTarget, period_id: null });
//     setFeeMode('create');
//     setFeeSaveError('');
//     setFeeForm({
//       hostel_fee: String(lastPeriod?.hostel_fee ?? historyTarget.hostel_fee ?? 0),
//       mess_fee: String(lastPeriod?.mess_fee ?? historyTarget.mess_fee ?? 0),
//       start_date: monthValue(new Date(`${joiningDate.slice(0, 10)}T00:00:00`)),
//       end_date: monthValue(new Date(`${courseEnd.slice(0, 10)}T00:00:00`)),
//       notes: '',
//     });
//     setHistoryModal(false);
//     setEditModal(true);
//   };

//   const deleteMonthlyFee = async (period: HostelFeePeriod) => {
//     if (!historyTarget || period.is_deleted || savingMonthlyAction) return;
//     const month = monthLabel(monthValue(new Date(`${period.period_from}T00:00:00`)));
//     if (!window.confirm(`Delete ${month} fee from calculations? Payment transaction history will be preserved.`)) return;
//     setSavingMonthlyAction(true);
//     try {
//       await api.delete(`/hostel/${historyTarget.hostel_record_id}/history/periods/${period.period_id}`);
//       toast.success(`${month} fee deleted.`);
//       await openHistory(historyTarget);
//       await load();
//     } catch (err: any) {
//       toast.error(err.response?.data?.message || 'Failed to delete monthly fee');
//     } finally { setSavingMonthlyAction(false); }
//   };

//   const restoreMonthlyFee = async (period: HostelFeePeriod) => {
//     if (!historyTarget || !period.is_deleted || savingMonthlyAction) return;
//     const previous = hostelHistory?.periods.filter(p => !p.is_deleted && p.period_from < period.period_from).slice(-1)[0];
//     const hostelRaw = window.prompt('Hostel fee for this month (₹):', String(previous?.hostel_fee ?? historyTarget.hostel_fee ?? 0));
//     if (hostelRaw === null) return;
//     const messRaw = window.prompt('Mess fee for this month (₹):', String(previous?.mess_fee ?? historyTarget.mess_fee ?? 0));
//     if (messRaw === null) return;
//     const hostelFee = Number(hostelRaw), messFee = Number(messRaw);
//     if (!Number.isFinite(hostelFee) || !Number.isFinite(messFee) || hostelFee < 0 || messFee < 0) {
//       toast.error('Enter valid non-negative hostel and mess fees.'); return;
//     }
//     setSavingMonthlyAction(true);
//     try {
//       await api.post(`/hostel/${historyTarget.hostel_record_id}/history/periods/${period.period_id}/restore`, { hostel_fee: hostelFee, mess_fee: messFee });
//       toast.success('Monthly fee added back.');
//       await openHistory(historyTarget);
//       await load();
//     } catch (err: any) {
//       toast.error(err.response?.data?.message || 'Failed to add monthly fee');
//     } finally { setSavingMonthlyAction(false); }
//   };

//   const deleteFeeSchedule = async () => {
//     if (!historyTarget) return;
//     const confirmed = window.confirm(
//       `Permanently delete ALL hostel fee data for ${historyTarget.full_name} (${historyTarget.student_code})? This removes every hostel fee period, fee schedule, fee revision, and hostel payment transaction for this student. This cannot be undone.`
//     );
//     if (!confirmed || deletingHistory) return;
//     setDeletingHistory(true);
//     try {
//       const response = await api.delete(`/hostel/${historyTarget.hostel_record_id}/history`);
//       const removed = response.data?.data || {};
//       // Update the open modal immediately instead of issuing another history GET
//       // for data that the server has just confirmed was deleted.
//       setHostelHistory({
//         active_schedule: null,
//         summary: { months: 0, total_fee: 0, total_paid: 0, total_pending: 0 },
//         periods: [], payments: [], revisions: [],
//       });
//       toast.success(`Hostel fee history cleared. ${toNum(removed.periods_removed)} periods and ${toNum(removed.payments_removed)} payments deleted.`);
//       await load();
//     } catch (err: any) {
//       toast.error(err.response?.data?.message || 'Failed to clear hostel fee history');
//     } finally {
//       setDeletingHistory(false);
//     }
//   };

//   const openReceipt = (student: HostelStudent) => {
//     // A receipt represents one actual payment transaction, not the full monthly fee
//     // or the cumulative amount paid. Partial payments are therefore receiptable.
//     if (!student.period_id || student.period_last_payment_amount <= 0) {
//       toast.info('No payment transaction is available for this month yet.');
//       return;
//     }
//     setReceiptTarget(student);
//     setReceiptAmount(String(student.period_last_payment_amount));
//     setReceiptPaymentDate(student.period_last_payment_date || localISO(new Date()));
//     setReceiptStaff(seniorStaff[0] || '');
//   };
//   const saveSeniorStaff = () => {
//     const names = [...new Set(staffDraft.split(/\n|,/).map(n => n.trim()).filter(Boolean))];
//     setSeniorStaff(names);
//     localStorage.setItem('hostel_senior_staff', JSON.stringify(names));
//     setStaffSettingsOpen(false);
//     toast.success('Senior staff list saved on this browser');
//   };
//   const printReceipt = () => window.print();
//   const downloadReceipt = () => {
//     if (!receiptTarget) return;
//     const html = document.getElementById('hostel-receipt-print')?.outerHTML;
//     if (!html) return;
//     const blob = new Blob([`<!doctype html><html><head><meta charset=\"utf-8\"><title>Nalam Trust Receipt</title><style>body{font-family:Georgia,serif;padding:25px;color:#172554}.receipt{border:3px double #283c75;padding:28px;max-width:850px;margin:auto;min-height:360px}.brand{text-align:center;font-size:30px;font-weight:bold;letter-spacing:1px}.label{text-align:center;background:#283c75;color:white;width:max-content;margin:8px auto;padding:5px 18px;font-weight:bold}.line{margin:24px 0;border-bottom:1px dotted #333;padding:8px 0}.amount{border:1px solid #283c75;padding:12px;font-size:22px;font-weight:bold;width:180px}.handover{text-align:right;margin-top:40px}</style></head><body>${html}</body></html>`], {type:'text/html'});
//     const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href=url; a.download=`Receipt-${receiptTarget.student_code}-${periodMonth}.html`; a.click(); URL.revokeObjectURL(url);
//   };

//   const previewTotal = (parseFloat(feeForm.hostel_fee) || 0) + (parseFloat(feeForm.mess_fee) || 0);
//   const previewPending = Math.max(0, previewTotal - (editTarget?.discount || 0) - (editTarget?.paid_amount || 0));
//   const previewMonths = monthDifference(feeForm.start_date, feeForm.end_date);
//   const previewRangeTotal = previewTotal * previewMonths;
//   const uniqueEditPeriods = useMemo(() => {
//     const byMonth = new Map<string, HostelFeePeriod>();
//     for (const period of editPeriodsSnapshot) {
//       const month = String(period.period_from || '').slice(0, 7);
//       const prior = byMonth.get(month);
//       if (!prior || period.period_id > prior.period_id) byMonth.set(month, period);
//     }
//     return [...byMonth.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, period]) => period);
//   }, [editPeriodsSnapshot]);
//   const currentScheduleTotal = uniqueEditPeriods.reduce((sum, period) => sum + Math.max(0, period.total_fee - period.discount), 0);
//   const replacedFutureTotal = feeMode === 'revision'
//     ? uniqueEditPeriods.filter(period => String(period.period_from).slice(0, 7) >= feeForm.start_date && String(period.period_from).slice(0, 7) < feeForm.end_date)
//       .reduce((sum, period) => sum + Math.max(0, period.total_fee - period.discount), 0)
//     : 0;
//   const previewCourseTotal = feeMode === 'revision'
//     ? Math.max(0, currentScheduleTotal - replacedFutureTotal + previewRangeTotal)
//     : previewRangeTotal;

//   return (
//     <div>
//       <div className="page-header">
//         <div>
//           <h1 className="page-title">🏠 Hostel Management</h1>
//           <p className="page-subtitle">Monthly hostel &amp; mess billing, payments and outstanding by student</p>
//         </div>
//         <button type="button" className="btn btn-primary" onClick={() => navigate('/students/add')}>
//           <FiPlus style={{ marginRight: 6 }} /> Add hostel student
//         </button>
//       </div>

//       <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 14, marginBottom: 18 }}>
//         {[
//           { label: 'Hostel Students', value: String(totalStudents), icon: <FiHome />, color: 'var(--text-primary)' },
//           { label: `Total Fee · till ${tillMonthLabel}`, value: fmt(totalFee), icon: <FiCreditCard />, color: '#f59e0b' },
//           { label: 'Total Paid', value: fmt(totalPaid), icon: <FiCheckCircle />, color: '#10b981' },
//           { label: 'Total Pending', value: fmt(totalPending), icon: <FiClock />, color: '#ef4444' },
//         ].map(card => <div className="card" key={card.label} style={{ display: 'flex', alignItems: 'center', gap: 14, margin: 0, padding: '18px 20px' }}>
//           <div style={{ width: 46, height: 46, display: 'grid', placeItems: 'center', borderRadius: 13, background: 'rgba(99,102,241,0.13)', color: card.color, fontSize: 22 }}>{card.icon}</div>
//           <div><div style={{ fontSize: 22, fontWeight: 800, color: card.color }}>{card.value}</div><div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{card.label}</div></div>
//         </div>)}
//       </div>

//       <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
//         {(['billing', 'outstanding', 'students'] as const).map(tab => <button key={tab} type="button"
//           className={`btn ${hostelTab === tab ? 'btn-primary' : 'btn-secondary'}`}
//           onClick={() => { setHostelTab(tab); setHistoryModal(false); setHistoryTarget(null); if (tab !== 'outstanding') void load(); }}>
//           {tab === 'billing' ? 'Billing' : tab === 'outstanding' ? 'Outstanding' : 'Students'}
//         </button>)}
//       </div>

//       {!historyModal && <div className="card">
//         <h3 style={{ margin: '0 0 14px', fontSize: 16 }}>{hostelTab === 'outstanding' ? 'Outstanding Students' : hostelTab === 'billing' ? 'Monthly Billing' : 'Students'}</h3>
//         <div className="search-bar" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
//           <div className="search-input-wrap" style={{ flex: 1, minWidth: 220, maxWidth: 460 }}>
//             <FiSearch className="search-icon" />
//             <input className="form-control search-input" placeholder="Search name / ID / mobile" value={search} onChange={e => setSearch(e.target.value)} />
//           </div>
//           <button type="button" className="btn btn-secondary" onClick={() => void load()} disabled={loading}>
//             <FiRefreshCw style={{ marginRight: 6 }} /> {loading ? 'Refreshing...' : 'Refresh'}
//           </button>
//           {hostelTab === 'billing' && <button type="button" className="btn btn-secondary" onClick={() => { setSelectedBillPrintIds([]); setBillPrintOpen(true); }} disabled={!raisedBillStudents.length}>
//             <FiPrinter style={{ marginRight: 6 }} /> Print Bills
//           </button>}
//         </div>

//         {hostelTab === 'billing' && !loading && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 14, alignItems: 'end', padding: 16, margin: '16px 0', border: '1px solid var(--border-color, rgba(148,163,184,0.18))', borderRadius: 14, background: 'rgba(99,102,241,0.045)' }}>
//           <label style={{ display: 'grid', gap: 7, fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>Student
//             <select className="form-control" value={billingStudent ? String(billingStudent.hostel_record_id) : ''} onChange={e => {
//               const nextStudent = students.find(s => String(s.hostel_record_id) === e.target.value);
//               setBillingStudentId(e.target.value);
//               setBillingFees({ hostel_fee: '', mess_fee: '' });
//               const joinedMonth = nextStudent?.joining_date?.slice(0, 7);
//               if (joinedMonth && periodMonth < joinedMonth) setPeriodMonth(joinedMonth);
//             }}>
//               {students.map(s => <option key={s.hostel_record_id} value={s.hostel_record_id}>{s.full_name} ({s.student_code})</option>)}
//             </select>
//           </label>
//           <label style={{ display: 'grid', gap: 7, fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>Raise bill for
//             <select className="form-control" value={periodMonth} onChange={e => setPeriodMonth(e.target.value)} disabled={!billingMonthOptions.length}>
//               {billingMonthOptions.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
//             </select>
//           </label>
//           <label style={{ display: 'grid', gap: 7, fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>Hostel ₹
//             <input className="form-control" type="number" min="0" step="any" placeholder="0" value={billingFees.hostel_fee} onChange={e => setBillingFees(v => ({ ...v, hostel_fee: e.target.value }))} />
//           </label>
//           <label style={{ display: 'grid', gap: 7, fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>Mess ₹
//             <input className="form-control" type="number" min="0" step="any" placeholder="0" value={billingFees.mess_fee} onChange={e => setBillingFees(v => ({ ...v, mess_fee: e.target.value }))} />
//           </label>
//           <button type="button" className="btn btn-primary" style={{ minHeight: 42, whiteSpace: 'nowrap' }} onClick={submitSelectedBill} disabled={!billingStudent || !billingStudent.has_fee_schedule || !billingMonthOptions.includes(periodMonth)}>
//             Raise Bill
//           </button>
//         </div>}

//         {loading ? <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>Loading students...</div> : (hostelTab === 'billing' ? billingVisibleStudents : students.filter(st => hostelTab !== 'outstanding' || st.pending_balance > 0)).length === 0 ? (
//           <div className="empty-state"><div className="empty-state-icon">🏠</div><h3>{hostelTab === 'outstanding' ? 'No Outstanding Fees for this month' : 'No Hostel Students'}</h3><p>Students whose Accommodation Type is set to Hostel will appear here automatically.</p></div>
//         ) : (
//           <div className="table-container">
//             <table>
//               <thead><tr><th>Student Name</th><th>Student ID</th><th>Academic Year</th><th>Hostel Fee</th><th>Mess Fee</th><th>Total Fee</th><th>Paid</th><th>Pending</th><th>{hostelTab === 'billing' ? 'Action' : hostelTab === 'outstanding' ? 'Month Navigation' : 'Action'}</th></tr></thead>
//               <tbody>{(hostelTab === 'billing' ? billingVisibleStudents : students.filter(st => hostelTab !== 'outstanding' || st.pending_balance > 0)).map(student => {
//                 const rowStudent = hostelTab === 'outstanding' ? (outstandingRows[student.hostel_record_id] || student) : student;
//                 const rowMonth = outstandingMonths[student.hostel_record_id] || periodMonth;
//                 return (
//                 <tr key={student.hostel_record_id}>
//                   <td><button type="button" onClick={() => void openHistory(student)} style={{ padding: 0, border: 0, background: 'transparent', color: 'var(--text-primary)', fontWeight: 700, cursor: 'pointer' }}>{student.full_name}</button></td>
//                   <td>{student.student_code || '—'}</td>
//                   <td><span style={{ display: 'inline-block', padding: '4px 10px', borderRadius: 16, background: 'rgba(99,102,241,0.12)', color: 'var(--accent)', fontSize: 12, fontWeight: 700 }}>{studentAcademicYear(student)}</span></td>
//                   <td>{fmt(rowStudent.hostel_fee)}</td><td>{fmt(rowStudent.mess_fee)}</td><td style={{fontWeight:700,color:'var(--accent)'}}>{fmt(rowStudent.total_fee)}</td>
//                   <td style={{color:'#10b981',fontWeight:700}}>{fmt(rowStudent.period_paid_amount)}</td><td style={{color:selectedMonthPending(rowStudent)>0?'#ef4444':'var(--text-muted)',fontWeight:700}}>{fmt(selectedMonthPending(rowStudent))}</td>
//                   <td>
//                     {hostelTab === 'students' && <button type="button" className="btn btn-primary" style={{ padding: '7px 12px', fontSize: 12 }} onClick={() => void openHistory(student)}>View Details</button>}
//                     {hostelTab === 'billing' && (!student.has_fee_schedule
//                       ? <button type="button" className="btn btn-primary" style={{ padding: '7px 12px', fontSize: 12, whiteSpace: 'nowrap' }} onClick={() => void openEdit(student)}>Create Student</button>
//                       : student.total_fee > 0
//                         ? (selectedMonthPending(student) > 0
//                           ? <button type="button" className="btn btn-primary" style={{ padding: '7px 12px', fontSize: 12 }} onClick={() => navigate(`/payment-receipt?student_id=${student.student_id}&category=hostel&period_id=${student.period_id}`)}>Received</button>
//                           : <span style={{ color: '#10b981', fontWeight: 700 }}>✓ Paid</span>)
//                         : <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Not Raised</span>)}
//                     {hostelTab === 'outstanding' && <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><button type="button" className="btn btn-secondary" title="Previous month" disabled={student.joining_date ? rowMonth <= monthValue(new Date(`${student.joining_date}T00:00:00`)) : false} onClick={() => void loadOutstandingMonth(student, monthValue(new Date(Number(rowMonth.slice(0,4)), Number(rowMonth.slice(5,7))-2, 1)))} style={{ padding: '6px 12px', minWidth: 38, color: 'var(--text-primary)' }}>←</button><span style={{ fontSize: 11, color: 'var(--text-muted)', minWidth: 92, textAlign: 'center' }}>{monthLabel(rowMonth)}</span><button type="button" className="btn btn-secondary" title="Next month" disabled={rowMonth >= currentMonth} onClick={() => void loadOutstandingMonth(student, monthValue(new Date(Number(rowMonth.slice(0,4)), Number(rowMonth.slice(5,7)), 1)))} style={{ padding: '6px 12px', minWidth: 38, color: 'var(--text-primary)' }}>→</button></div>}
//                   </td>
//                 </tr>
//                 );
//               })}</tbody>
//             </table>
//           </div>
//         )}
//       </div>}

//       {editModal && editTarget && <div className="modal-overlay"><div className="modal" style={{ maxWidth: 520 }}>
//         <div className="modal-header"><h2 className="modal-title">{feeMode === 'revision' ? '✏️ Edit Future Hostel Fees' : '🧾 Create Student Hostel Setup'}</h2><button className="modal-close" onClick={() => setEditModal(false)}><FiX /></button></div>
//         <div style={{ marginBottom: 16, padding: '10px 14px', background: 'rgba(99,102,241,0.08)', borderRadius: 8 }}><div style={{ fontWeight: 700 }}>{editTarget.full_name}</div><div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{editTarget.student_code}</div></div>
//         <form onSubmit={handleSaveFee}>
//           <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 14 }}>{feeMode === 'revision' ? 'Choose the month from which the new monthly rates start. The course end month is fixed and cannot be changed. Paid months remain unchanged.' : 'Confirm the student joining month. Monthly fees remain zero until staff enters the Hostel and Mess amounts and raises a bill.'}</p>
//           {feeSaveError && <div role="alert" style={{ padding: '10px 12px', marginBottom: 14, borderRadius: 8, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.35)', color: '#ef4444', fontSize: 13 }}>{feeSaveError}</div>}
//           <div className="form-grid">
//             <div className="form-group" style={{ gridColumn: feeMode === 'create' ? '1 / -1' : undefined }}><label className="form-label">{feeMode === 'revision' ? 'Fee Increase From (Month) *' : 'Joining Month *'}</label><input type="month" className="form-control" min={feeMode === 'revision' && editTarget?.period_from ? editTarget.period_from.slice(0, 7) : editTarget?.joining_date ? editTarget.joining_date.slice(0, 7) : '2025-01'} max={feeMode === 'create' ? currentMonth : (feeForm.end_date || '2030-12')} value={feeForm.start_date} onChange={e => setFeeForm(f => ({ ...f, start_date: e.target.value }))} required /></div>
//             {feeMode === 'revision' && <><div className="form-group"><label className="form-label">Course End Month (exclusive) *</label><input type="month" className="form-control" min={feeForm.start_date || '2025-01'} max="2030-12" value={feeForm.end_date} onChange={e => setFeeForm(f => ({ ...f, end_date: e.target.value }))} disabled required /></div><div className="form-group"><label className="form-label">Hostel Fee (₹ / month)</label><input type="number" className="form-control" min="0" step="any" value={feeForm.hostel_fee} onChange={e => setFeeForm(f => ({ ...f, hostel_fee: e.target.value }))} required /></div><div className="form-group"><label className="form-label">Mess Fee (₹ / month)</label><input type="number" className="form-control" min="0" step="any" value={feeForm.mess_fee} onChange={e => setFeeForm(f => ({ ...f, mess_fee: e.target.value }))} required /></div><div className="form-group" style={{ gridColumn: '1 / -1' }}><label className="form-label">Notes</label><textarea className="form-control" rows={2} value={feeForm.notes} onChange={e => setFeeForm(f => ({ ...f, notes: e.target.value }))} /></div></>}
//           </div>
//           {feeMode === 'create' && <div style={{ padding: '12px 14px', background: 'rgba(16,185,129,0.07)', borderRadius: 8, marginBottom: 16, fontSize: 13 }}>After creating the student setup, the student will show as Not Raised. Zero-value monthly rows will be prepared from the Joining Month through {monthLabel(currentMonth)}. Add fees later in Billing using Raise Bill.</div>}
//           {feeMode === 'revision' && <div style={{ padding: '12px 14px', background: 'rgba(16,185,129,0.07)', borderRadius: 8, marginBottom: 16, fontSize: 13 }}>Monthly Total: <strong>{fmt(previewTotal)}</strong> · Updated range total: <strong>{fmt(previewRangeTotal)}</strong></div>}
//           <div className="form-actions"><button type="submit" className="btn btn-primary" disabled={savingFee}>{savingFee ? 'Saving...' : feeMode === 'revision' ? 'Update Schedule' : 'Create Schedule'}</button><button type="button" className="btn btn-secondary" onClick={() => setEditModal(false)}>Cancel</button></div>
//         </form>
//       </div></div>}

//       {payModal && payTarget && <div className="modal-overlay"><div className="modal" style={{ maxWidth: 460 }}>
//         <div className="modal-header"><h2 className="modal-title">💵 Add Payment</h2><button className="modal-close" onClick={() => setPayModal(false)}><FiX /></button></div>
//         <div style={{ marginBottom: 16, padding: '12px 14px', background: 'rgba(16,185,129,0.07)', borderRadius: 8 }}><div style={{ fontWeight: 700, marginBottom: 6 }}>{payTarget.full_name} — {payTarget.student_code}</div><div style={{ fontSize: 12, display: 'flex', gap: 16, flexWrap: 'wrap' }}><span>Period: <strong>{displayDate(payTarget.period_from)} - {displayDate(payTarget.period_to)}</strong></span><span>Total: <strong>{fmt(payTarget.total_fee)}</strong></span><span>Paid: <strong style={{ color: '#10b981' }}>{fmt(payTarget.period_paid_amount)}</strong></span><span>Pending: <strong style={{ color: Math.max(0, payTarget.total_fee - payTarget.discount - payTarget.period_paid_amount) > 0 ? '#ef4444' : '#10b981' }}>{fmt(Math.max(0, payTarget.total_fee - payTarget.discount - payTarget.period_paid_amount))}</strong></span></div></div>
//         <form onSubmit={handleSavePay}><div className="form-grid">
//           <div className="form-group"><label className="form-label">Amount (₹) *</label><input type="number" className="form-control" min="1" step="any" value={payForm.amount} onChange={e => setPayForm(f => ({ ...f, amount: e.target.value }))} required /></div>
//           <div className="form-group"><label className="form-label">Payment Date *</label><input type="date" className="form-control" value={payForm.payment_date} max={localISO(new Date())} onChange={e => setPayForm(f => ({ ...f, payment_date: e.target.value }))} required /></div>
//           <div className="form-group"><label className="form-label">Payment Method</label><select className="form-control" value={payForm.payment_method} onChange={e => setPayForm(f => ({ ...f, payment_method: e.target.value }))}><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank_transfer">Bank Transfer</option><option value="cheque">Cheque</option></select></div>
//           <div className="form-group"><label className="form-label">Reference</label><input className="form-control" value={payForm.reference} onChange={e => setPayForm(f => ({ ...f, reference: e.target.value }))} /></div>
//           <div className="form-group" style={{ gridColumn: '1 / -1' }}><label className="form-label">Notes</label><textarea className="form-control" rows={2} value={payForm.notes} onChange={e => setPayForm(f => ({ ...f, notes: e.target.value }))} /></div>
//         </div><div className="form-actions"><button type="submit" className="btn btn-primary" disabled={savingPay}>{savingPay ? 'Recording...' : 'Record Payment'}</button><button type="button" className="btn btn-secondary" onClick={() => setPayModal(false)}>Cancel</button></div></form>
//       </div></div>}

//       {discountModal && discountTarget && <div className="modal-overlay" onClick={() => setDiscountModal(false)}><div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 420 }}>
//         <div className="modal-header"><h2 className="modal-title">🏷️ Apply Discount</h2><button className="modal-close" onClick={() => setDiscountModal(false)}><FiX /></button></div>
//         <div style={{ marginBottom: 16, padding: '12px 14px', background: 'rgba(245,158,11,0.07)', borderRadius: 8 }}><div style={{ fontWeight: 700, marginBottom: 6 }}>{discountTarget.full_name} — {discountTarget.student_code}</div><div style={{ fontSize: 12, display: 'flex', gap: 12, flexWrap: 'wrap' }}><span>Period: <strong>{displayDate(discountTarget.period_from)} - {displayDate(discountTarget.period_to)}</strong></span><span>Actual: <strong>{fmt(discountTarget.total_fee)}</strong></span><span>Discount: <strong style={{ color: '#f59e0b' }}>{fmt(discountTarget.discount)}</strong></span><span>Pending: <strong>{fmt(discountTarget.pending_balance)}</strong></span></div></div>
//         <form onSubmit={handleSaveDiscount}><div className="form-group"><label className="form-label">Discount Amount (₹) *</label><input type="number" className="form-control" min="0" step="any" value={discountAmount} onChange={e => setDiscountAmount(e.target.value)} required />{Number(discountAmount) > 0 && <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>Final Fee: <strong style={{ color: 'var(--teal)' }}>{fmt(Math.max(0, discountTarget.total_fee - Number(discountAmount)))}</strong> · Pending: <strong>{fmt(Math.max(0, discountTarget.total_fee - Number(discountAmount) - discountTarget.paid_amount))}</strong></p>}</div><div className="form-actions"><button type="submit" className="btn btn-primary" disabled={savingDiscount}>{savingDiscount ? 'Applying...' : '✓ Apply Discount'}</button><button type="button" className="btn btn-secondary" onClick={() => setDiscountModal(false)}>Cancel</button></div></form>
//       </div></div>}

//       {historyModal && historyTarget && <div className="card" style={{ marginTop: 16 }}>
//         <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
//           <h2 style={{ margin: 0, fontSize: 20 }}>📋 {historyTarget.full_name} — Fee &amp; Payment Details</h2>
//           <button type="button" className="btn btn-secondary" onClick={() => { setHistoryModal(false); setHistoryTarget(null); }}>← Back to Students</button>
//         </div>
//         {!loadingHistory && hostelHistory && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12, flexShrink: 0 }}>
//           {!hostelHistory.active_schedule && <button className="btn btn-primary" type="button" onClick={startNewScheduleFromHistory}>Create New Fee Schedule</button>}
//           {(hostelHistory.active_schedule || hostelHistory.periods.length > 0 || hostelHistory.payments.length > 0 || hostelHistory.revisions.length > 0) && <button className="btn btn-danger" type="button" onClick={deleteFeeSchedule} disabled={deletingHistory}>{deletingHistory ? 'Deleting...' : 'Delete All Fee & Payment History'}</button>}
//         </div>}
//         <div style={{ marginBottom: 12, padding: '10px 14px', background: 'rgba(99,102,241,0.08)', borderRadius: 8, flexShrink: 0 }}><div style={{ fontWeight: 700 }}>{historyTarget.full_name} — {historyTarget.student_code}</div><div style={{ fontSize: 12, marginTop: 4 }}>Course: <strong>{historyTarget.course_name || '—'}</strong> · Joining: <strong>{displayDate(historyTarget.joining_date)}</strong>{hostelHistory?.active_schedule && <> · Schedule: <strong>{monthLabel(monthValue(new Date(`${hostelHistory.active_schedule.start_date}T00:00:00`)))} – {monthLabel(monthAfterDate(hostelHistory.active_schedule.end_date))}</strong></>} · Fee periods: <strong>{hostelHistory?.summary.months ?? '—'} months</strong></div></div>
//         {loadingHistory ? <div style={{ padding: 30, textAlign: 'center', color: 'var(--text-muted)' }}>Loading complete history...</div> : !hostelHistory ? <div className="empty-state" style={{ padding: 30 }}>History could not be loaded.</div> : <div style={{ minHeight: 0, paddingRight: 4 }}>
//           <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 16 }}>
//             {[{ label: 'Total Scheduled Fee', value: fmt(hostelHistory.summary.total_fee), color: '#f59e0b' }, { label: 'Total Paid', value: fmt(hostelHistory.summary.total_paid), color: '#10b981' }, { label: 'Remaining Balance', value: fmt(hostelHistory.summary.total_pending), color: hostelHistory.summary.total_pending > 0 ? '#ef4444' : '#10b981' }].map(card => <div key={card.label} style={{ padding: '12px 14px', borderRadius: 8, background: 'var(--bg-secondary, rgba(255,255,255,0.04))', border: '1px solid var(--border-light)' }}><div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 5 }}>{card.label}</div><div style={{ fontSize: 18, fontWeight: 800, color: card.color }}>{card.value}</div></div>)}
//           </div>
//           <h3 style={{ fontSize: 14, margin: '4px 0 8px' }}>Monthly Fee Schedule</h3>
//           {hostelHistory.periods.length === 0 ? <div className="empty-state" style={{ padding: 18 }}>No fee periods saved yet.</div> : <div className="table-container" style={{ maxHeight: 280, overflow: 'auto', marginBottom: 18 }}><table><thead><tr><th>Month / Period</th><th>Hostel</th><th>Mess</th><th>Total Fee</th><th>Paid</th><th>Pending</th><th>Status</th><th>Action</th></tr></thead><tbody>{hostelHistory.periods.map(period => { const month = monthLabel(monthValue(new Date(`${period.period_from}T00:00:00`))); const billedAmount = Math.max(0, period.total_fee - period.discount); const cleared = billedAmount > 0 && period.pending_balance <= 0; const notBilled = billedAmount <= 0; const deleted = Boolean(period.is_deleted); return <tr key={period.period_id} style={deleted ? { opacity: 0.72 } : undefined}><td><strong>{month}</strong><div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{displayDate(period.period_from)} – {displayDate(period.period_to)}</div></td><td>{fmt(deleted ? 0 : period.hostel_fee)}</td><td>{fmt(deleted ? 0 : period.mess_fee)}</td><td style={{ fontWeight: 700 }}>{fmt(deleted ? 0 : Math.max(0, period.total_fee - period.discount))}</td><td style={{ color: '#10b981', fontWeight: 700 }}>{fmt(deleted ? 0 : period.paid_amount)}</td><td style={{ color: !deleted && period.pending_balance > 0 ? '#ef4444' : '#10b981', fontWeight: 700 }}>{fmt(deleted ? 0 : period.pending_balance)}</td><td><span style={{ color: deleted || notBilled ? '#94a3b8' : cleared ? '#10b981' : period.paid_amount > 0 ? '#f59e0b' : '#ef4444', fontSize: 11, fontWeight: 700 }}>{deleted ? 'DELETED' : notBilled ? 'NOT BILLED' : cleared ? 'PAID' : period.paid_amount > 0 ? 'PARTIAL' : 'PENDING'}</span></td><td>{deleted ? <button type="button" className="btn btn-primary" style={{ padding: '5px 8px', fontSize: 11 }} disabled={savingMonthlyAction} onClick={() => restoreMonthlyFee(period)}><FiPlus /> Add New</button> : <button type="button" className="btn btn-danger" style={{ padding: '5px 8px', fontSize: 11 }} disabled={savingMonthlyAction} title={`Delete ${month}`} onClick={() => deleteMonthlyFee(period)}><FiTrash2 /></button>}</td></tr>; })}</tbody></table></div>}
//           <h3 style={{ fontSize: 14, margin: '4px 0 8px' }}>Fee Change History</h3>
//           {hostelHistory.revisions.length === 0 ? <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '8px 0 14px' }}>No fee revisions recorded by the new history tracker yet. Existing monthly rates remain visible above.</div> : <div className="table-container" style={{ maxHeight: 180, overflow: 'auto', marginBottom: 18 }}><table><thead><tr><th>Effective From</th><th>Effective To</th><th>Previous Monthly Total</th><th>New Monthly Total</th><th>Changed By</th><th>Notes</th></tr></thead><tbody>{hostelHistory.revisions.map(rev => <tr key={rev.id}><td>{displayDate(rev.effective_from)}</td><td>{displayDate(rev.effective_to)}</td><td>{rev.previous_hostel_fee == null || rev.previous_mess_fee == null ? '—' : fmt(rev.previous_hostel_fee + rev.previous_mess_fee)}</td><td style={{ color: '#f59e0b', fontWeight: 700 }}>{fmt(rev.new_hostel_fee + rev.new_mess_fee)}</td><td>{rev.changed_by_name || '—'}</td><td>{rev.notes || '—'}</td></tr>)}</tbody></table></div>}
//           <h3 style={{ fontSize: 14, margin: '4px 0 8px' }}>Payment Transactions</h3>
//           {hostelHistory.payments.length === 0 ? <div className="empty-state" style={{ padding: 18 }}>No payments recorded for this student yet.</div> : <div className="table-container" style={{ maxHeight: 200, overflow: 'auto', marginBottom: 12 }}><table><thead><tr><th>Payment Date</th><th>Fee Month</th><th>Amount</th><th>Method</th><th>Reference</th><th>Recorded By</th></tr></thead><tbody>{hostelHistory.payments.map(payment => <tr key={payment.id}><td>{displayDate(payment.payment_date)}</td><td>{payment.period_from ? monthLabel(monthValue(new Date(`${payment.period_from}T00:00:00`))) : '—'}</td><td style={{ fontWeight: 700, color: '#10b981' }}>{fmt(payment.amount)}</td><td>{payment.payment_method}</td><td>{payment.reference || '—'}</td><td>{payment.recorded_by_name || '—'}</td></tr>)}</tbody></table></div>}
//         </div>}
//       </div>}

//       {staffSettingsOpen && <div className="modal-overlay" onClick={() => setStaffSettingsOpen(false)}><div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 480 }}><div className="modal-header"><h2 className="modal-title">Senior Staff Settings</h2><button className="modal-close" onClick={() => setStaffSettingsOpen(false)}><FiX /></button></div><p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Add one senior staff name per line. These names appear in the receipt’s Handover By dropdown.</p><textarea className="form-control" rows={5} value={staffDraft} onChange={e => setStaffDraft(e.target.value)} placeholder="Senior staff name 1\nSenior staff name 2" /><div className="form-actions"><button className="btn btn-primary" onClick={saveSeniorStaff}>Save Staff</button><button className="btn btn-secondary" onClick={() => setStaffSettingsOpen(false)}>Cancel</button></div></div></div>}

//       {billPrintOpen && <div className="modal-overlay" onClick={() => setBillPrintOpen(false)}><div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 620, width: 'min(620px, 94vw)' }}>
//         <div className="modal-header"><h2 className="modal-title"><FiPrinter style={{ marginRight: 8 }} /> Print Hostel Bills</h2><button className="modal-close" onClick={() => setBillPrintOpen(false)}><FiX /></button></div>
//         <p style={{ color: 'var(--text-muted)', fontSize: 13, margin: '0 0 14px' }}>Select the students whose {monthLabel(periodMonth)} bill has already been raised. Only raised bills are listed here.</p>
//         <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 12 }}>
//           <strong>{monthLabel(periodMonth)} · {raisedBillStudents.length} raised bill(s)</strong>
//           <button type="button" className="btn btn-secondary" style={{ padding: '6px 10px', fontSize: 12 }} onClick={() => setSelectedBillPrintIds(selectedBillPrintIds.length === raisedBillStudents.length ? [] : raisedBillStudents.map(s => s.hostel_record_id))}>{selectedBillPrintIds.length === raisedBillStudents.length ? 'Clear All' : 'Select All'}</button>
//         </div>
//         {raisedBillStudents.length === 0 ? <div className="empty-state">No raised bills available for this month.</div> : <div style={{ maxHeight: 340, overflowY: 'auto', border: '1px solid var(--border-color)', borderRadius: 10 }}>
//           {raisedBillStudents.map(student => <label key={student.hostel_record_id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderBottom: '1px solid var(--border-color)', cursor: 'pointer' }}>
//             <input type="checkbox" checked={selectedBillPrintIds.includes(student.hostel_record_id)} onChange={e => setSelectedBillPrintIds(ids => e.target.checked ? [...ids, student.hostel_record_id] : ids.filter(id => id !== student.hostel_record_id))} />
//             <span style={{ flex: 1 }}><strong>{student.full_name}</strong><small style={{ display: 'block', color: 'var(--text-muted)' }}>{student.student_code}</small></span>
//             <strong>{fmt(student.total_fee)}</strong>
//           </label>)}
//         </div>}
//         <div className="form-actions"><button type="button" className="btn btn-primary" disabled={!selectedBillPrintStudents.length} onClick={() => window.print()}><FiPrinter style={{ marginRight: 6 }} /> Print Selected ({selectedBillPrintStudents.length})</button><button type="button" className="btn btn-secondary" onClick={() => setBillPrintOpen(false)}>Cancel</button></div>
//       </div></div>}

//       <div id="hostel-bill-print-root" aria-hidden="true">
//         {selectedBillPrintStudents.map(student => {
//           const total = Math.max(0, student.total_fee - student.discount);
//           const paid = student.period_paid_amount;
//           const due = Math.max(0, total - paid);
//           const billNo = `HB-${student.period_id}-${student.student_code || student.student_id}`;
//           return <section className="hostel-bill-print-page" key={student.hostel_record_id}>
//             <h1>HOSTEL BILL</h1><hr />
//             <div className="hostel-bill-print-grid">
//               <span>Bill No.</span><strong>{billNo}</strong>
//               <span>Bill Date</span><strong>{displayDate(localISO(new Date()))}</strong>
//               <span>Reg. No.</span><strong>{student.student_code}</strong>
//               <span>Student Name</span><strong>{student.full_name}</strong>
//               <span>Year</span><strong>{studentAcademicYear(student)}</strong>
//               <span>Fee Type</span><strong>Hostel / Mess Fee</strong>
//               <span>Bill Month</span><strong>{monthLabel(periodMonth)}</strong>
//             </div>
//             <hr />
//             <div className="hostel-bill-print-line"><span>Hostel Fee</span><strong>{fmt(student.hostel_fee)}.00</strong></div>
//             <div className="hostel-bill-print-line"><span>Mess Fee</span><strong>{fmt(student.mess_fee)}.00</strong></div>
//             <div className="hostel-bill-print-line hostel-bill-print-total"><span>Bill Amount</span><strong>{fmt(total)}.00</strong></div>
//             <div className="hostel-bill-print-line"><span>Total Paid</span><strong>{fmt(paid)}.00</strong></div>
//             <div className="hostel-bill-print-line"><span>Balance Due</span><strong>{fmt(due)}.00</strong></div>
//             <hr />
//             <div className="hostel-bill-print-line"><strong>Total Outstanding</strong><strong>{fmt(student.pending_balance)}.00</strong></div>
//             <hr /><footer>Computer generated bill<br />Thank you</footer>
//           </section>;
//         })}
//       </div>
//       <style>{`#hostel-bill-print-root{display:none}@media print{body *{visibility:hidden!important}#hostel-bill-print-root,#hostel-bill-print-root *{visibility:visible!important}#hostel-bill-print-root{display:block!important;position:absolute;inset:0;width:100%;background:#fff;color:#111}.hostel-bill-print-page{display:block;box-sizing:border-box;width:100%;min-height:270mm;padding:14mm 16mm;background:#fff;color:#111;font:14pt Arial,sans-serif;break-inside:avoid;page-break-inside:avoid}.hostel-bill-print-page:not(:last-child){break-after:page;page-break-after:always}.hostel-bill-print-page:last-child{break-after:auto;page-break-after:auto}.hostel-bill-print-page h1{text-align:center;font-size:23pt;letter-spacing:2px;margin:0 0 16px}.hostel-bill-print-page hr{border:0;border-top:2px dashed #222;margin:14px 0}.hostel-bill-print-grid{display:grid;grid-template-columns:38% 62%;gap:13px 8px;padding:8px 0 16px}.hostel-bill-print-line{display:flex;justify-content:space-between;gap:16px;padding:11px 0}.hostel-bill-print-total{font-size:19pt;font-weight:800;margin-top:8px}.hostel-bill-print-page footer{text-align:center;line-height:2;margin-top:26px}.hostel-bill-print-page strong{font-weight:700}}`}</style>

//       {receiptTarget && <div className="modal-overlay receipt-overlay" onClick={() => setReceiptTarget(null)}><style>{`@media print { body * { visibility: hidden !important; } #hostel-receipt-print, #hostel-receipt-print * { visibility: visible !important; } #hostel-receipt-print { position: fixed; left: 0; top: 0; width: 100%; max-width: none !important; margin: 0 !important; box-sizing: border-box; } .no-print { display: none !important; } }`}</style><div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 860, width: 'min(860px, 96vw)', maxHeight: '94vh', overflowY: 'auto' }}><div className="modal-header no-print"><h2 className="modal-title">Receipt Preview</h2><button className="modal-close" onClick={() => setReceiptTarget(null)}><FiX /></button></div><div id="hostel-receipt-print" className="receipt" style={{ border: '3px double #283c75', padding: 28, minHeight: 390, background: '#fff', color: '#172554', fontFamily: 'Georgia, serif', maxWidth: 800, margin: '0 auto' }}><div style={{ textAlign: 'center', fontSize: 30, fontWeight: 800, letterSpacing: 1 }}>NALAM TRUST</div><div style={{ textAlign: 'center', margin: '8px auto 24px', background: '#283c75', color: '#fff', width: 'max-content', padding: '5px 18px', fontWeight: 700 }}>RECEIPT</div><div style={{ textAlign: 'right', marginBottom: 20 }}>Date: {displayDate(receiptPaymentDate)}</div><div style={{ borderBottom: '1px dotted #333', padding: '14px 0' }}>Received with thanks from M/s. <strong>{receiptTarget.full_name}</strong></div><div style={{ borderBottom: '1px dotted #333', padding: '14px 0' }}>a sum of Rupees <strong>{fmt(receiptAmount)}</strong></div><div style={{ borderBottom: '1px dotted #333', padding: '14px 0' }}>towards <strong>Hostel &amp; Mess Fees — {monthLabel(periodMonth)}</strong></div><div style={{ marginTop: 26, display: 'flex', justifyContent: 'space-between', alignItems: 'end' }}><div style={{ border: '1px solid #283c75', padding: 12, fontSize: 22, fontWeight: 800, minWidth: 160 }}>{fmt(receiptAmount)}</div><div style={{ textAlign: 'right' }}>For NALAM TRUST<br/><br/><strong>Handover By: {receiptStaff || '________________'}</strong><br/><small>Trustee / Managing Trustee</small></div></div></div><div className="form-actions no-print" style={{ justifyContent: 'flex-end' }}><label style={{ marginRight: 'auto', minWidth: 220 }}>Payment Date<input type="date" className="form-control" value={receiptPaymentDate} onChange={e => setReceiptPaymentDate(e.target.value)} /></label><label style={{ minWidth: 220 }}>Handover By<select className="form-control" value={receiptStaff} onChange={e => setReceiptStaff(e.target.value)}><option value="">Select Senior Staff</option>{seniorStaff.map(name => <option key={name} value={name}>{name}</option>)}</select></label><button className="btn btn-secondary" onClick={downloadReceipt}><FiDownload style={{ marginRight: 5 }} />Download</button><button className="btn btn-primary" onClick={printReceipt}><FiPrinter style={{ marginRight: 5 }} />Print</button></div></div></div>}

//     </div>
//   );
// };

// export default HostelList;
