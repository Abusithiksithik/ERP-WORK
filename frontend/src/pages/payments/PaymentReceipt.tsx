import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FiSearch, FiPrinter, FiCreditCard, FiRefreshCw, FiArrowLeft, FiClock, FiEdit2, FiTrash2 } from 'react-icons/fi';
import { toast } from 'react-toastify';
import api from '../../api/axios';

type AnyRow = Record<string, any>;
const money = (v: unknown) => `₹${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const today = () => new Date().toISOString().slice(0, 10);
const displayDate = (value: unknown) => { const raw = String(value || '').slice(0, 10); const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${m[3]}-${m[2]}-${m[1]}` : raw || '-'; };
const html = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const methodLabel = (m: AnyRow) => m.method_type === 'bank' ? `Bank${m.bank_name ? ` - ${m.bank_name}` : ''}` : m.method_type === 'upi' ? `UPI${m.upi_id ? ` - ${m.upi_id}` : ''}` : 'Cash';
const studentYearLabel = (s: AnyRow) => {
  const direct = s.academic_year_label || s.year_label || s.year_name || s.year || s.course_year;
  if (direct && /(?:1st|2nd|3rd|\d+(?:th|st|nd|rd))\s*year/i.test(String(direct))) return String(direct);
  if (direct && /^\d+$/.test(String(direct))) {
    const n = Number(direct);
    return `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'} Year`;
  }
  const batch = String(s.batch_name || '').match(/(20\d{2})\s*[-–/]\s*(20\d{2})/);
  if (batch) {
    const now = new Date();
    const academicStart = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    const year = academicStart - Number(batch[1]) + 1;
    if (year > 0) return `${year}${year === 1 ? 'st' : year === 2 ? 'nd' : year === 3 ? 'rd' : 'th'} Year`;
  }
  return direct ? String(direct) : '-';
};

const PaymentReceipt: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const preselected = useRef(false);
  const [students, setStudents] = useState<AnyRow[]>([]);
  const [search, setSearch] = useState('');
  const [student, setStudent] = useState<AnyRow | null>(null);
  const [methods, setMethods] = useState<AnyRow[]>([]);
  const [enrollments, setEnrollments] = useState<AnyRow[]>([]);
  const [tuitionPayments, setTuitionPayments] = useState<AnyRow[]>([]);
  const [hostel, setHostel] = useState<AnyRow | null>(null);
  const [hostelHistory, setHostelHistory] = useState<AnyRow | null>(null);
  const [exam, setExam] = useState<AnyRow | null>(null);
  const [examPayments, setExamPayments] = useState<AnyRow[]>([]);
  const [category, setCategory] = useState<'tuition' | 'hostel' | 'exam'>('tuition');
  const [periodId, setPeriodId] = useState('');
  const [selectedEnrollmentId, setSelectedEnrollmentId] = useState('');
  const [form, setForm] = useState({ amount: '', methodId: '', paymentDate: today(), reference: '', notes: '' });
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lastReceipt, setLastReceipt] = useState<AnyRow | null>(null);
  const [showOverallHistory, setShowOverallHistory] = useState(false);
  const [overallRows, setOverallRows] = useState<AnyRow[]>([]);
  const [overallSearch, setOverallSearch] = useState('');
  const [overallFeeType, setOverallFeeType] = useState('');
  const [overallLoading, setOverallLoading] = useState(false);
  const [editingOverall, setEditingOverall] = useState<AnyRow | null>(null);
  const [overallEditForm, setOverallEditForm] = useState({ amount: '', payment_date: today(), payment_method: 'cash', payment_method_id: '', reference: '' });
  const [overallSaving, setOverallSaving] = useState(false);

  const loadBase = useCallback(async () => {
    setLoading(true);
    try {
      const [first, discontinuedFirst, methodRes] = await Promise.all([
        api.get('/students', { params: { page: 1, limit: 100 } }),
        api.get('/students/discontinued', { params: { page: 1, limit: 100 } }),
        api.get('/payment-methods'),
      ]);
      const pageRequests = (url: string, firstPage: AnyRow) => {
        const pages = Math.ceil(Number(firstPage.data.total || firstPage.data.data?.length || 0) / 100);
        return Array.from({ length: Math.max(0, pages - 1) }, (_, i) => api.get(url, { params: { page: i + 2, limit: 100 } }));
      };
      const [regularRest, discontinuedRest] = await Promise.all([
        Promise.all(pageRequests('/students', first)),
        Promise.all(pageRequests('/students/discontinued', discontinuedFirst)),
      ]);
      const allStudents = [
        ...(first.data.data || []), ...regularRest.flatMap(r => r.data.data || []),
        ...(discontinuedFirst.data.data || []), ...discontinuedRest.flatMap(r => r.data.data || []),
      ];
      setStudents(allStudents.sort((a, b) => String(a.full_name).localeCompare(String(b.full_name))));
      setMethods((methodRes.data.data || []).filter((m: AnyRow) => m.is_enabled));
    } catch (e: any) { toast.error(e.response?.data?.message || 'Unable to load students/payment methods'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { loadBase(); }, [loadBase]);

  const loadStudent = useCallback(async (s: AnyRow) => {
    setStudent(s); setDetailLoading(true); setLastReceipt(null); setPeriodId('');
    try {
      const [enrRes, tuitionRes, hostelRecordRes, examRes] = await Promise.all([
        api.get('/enrollments', { params: { student_id: s.id } }),
        api.get('/payments', { params: { student_id: s.id, status: 'verified' } }),
        api.get(`/hostel/student/${s.id}`),
        api.get('/exam-fees', { params: { search: s.student_id } }),
      ]);
      const approvedEnrollments = enrRes.data.data || [];
      setEnrollments(approvedEnrollments);
      setSelectedEnrollmentId(approvedEnrollments.find((en: AnyRow) => en.status === 'approved') ? String(approvedEnrollments.find((en: AnyRow) => en.status === 'approved').id) : '');
      setTuitionPayments(tuitionRes.data.data || []);
      const hr = hostelRecordRes.data.data || null;
      setHostel(hr);
      if (hr?.hostel_record_id) {
        const h = await api.get(`/hostel/${hr.hostel_record_id}/history`);
        setHostelHistory(h.data.data);
      } else setHostelHistory(null);
      const er = (examRes.data.data || []).find((r: AnyRow) => Number(r.student_id) === Number(s.id));
      setExam(er || null);
      if (er?.exam_fee_record_id) {
        const eh = await api.get(`/exam-fees/${er.exam_fee_record_id}/payments`);
        setExamPayments(eh.data.data || []);
      } else setExamPayments([]);
    } catch (e: any) { toast.error(e.response?.data?.message || 'Unable to load this student fee details'); }
    finally { setDetailLoading(false); }
  }, []);

  useEffect(() => {
    if (loading || !students.length || preselected.current) return;
    const studentId = searchParams.get('student_id');
    if (!studentId) return;
    const target = students.find((item: AnyRow) => Number(item.id) === Number(studentId));
    if (!target) return;
    preselected.current = true;
    void loadStudent(target).then(() => {
      setCategory(searchParams.get('category') === 'hostel' ? 'hostel' : 'tuition');
      setPeriodId(searchParams.get('period_id') || '');
    });
  }, [loading, students, searchParams, loadStudent]);

  const tuitionTotal = useMemo(() => enrollments.reduce((sum, e) => sum + Math.max(0, Number(e.total_fee || 0) - Number(e.discount || 0)), 0), [enrollments]);
  const tuitionPaid = useMemo(() => enrollments.reduce((sum, e) => sum + Number(e.amount_paid || 0), 0), [enrollments]);
  const tuitionPending = Math.max(0, tuitionTotal - tuitionPaid);
  const selectedEnrollment = enrollments.find(e => String(e.id) === selectedEnrollmentId) || enrollments[0];
  const selectedTuitionPending = selectedEnrollment?.status === 'approved' ? Math.max(0, Number(selectedEnrollment.balance_amount || 0)) : 0;
  const hostelTotal = Number(hostelHistory?.summary?.total_fee || 0);
  const hostelPaid = Number(hostelHistory?.summary?.total_paid || 0);
  const hostelPending = Number(hostelHistory?.summary?.total_pending || 0);
  const examTotal = Math.max(0, Number(exam?.exam_fee || 0) - Number(exam?.discount || 0));
  const examPaid = Number(exam?.paid_amount || 0);
  const examPending = Math.max(0, examTotal - examPaid);

  const periods = (hostelHistory?.periods || []).filter((p: AnyRow) => !p.is_deleted);
  const selectedPeriod = periods.find((p: AnyRow) => String(p.period_id) === periodId) || periods.find((p: AnyRow) => Number(p.pending_balance) > 0) || periods[0];
  const hostelSelectedDue = selectedPeriod ? Math.max(0, Number(selectedPeriod.pending_balance || 0)) : 0;
  const due = category === 'tuition' ? selectedTuitionPending : category === 'hostel' ? hostelSelectedDue : examPending;
  const paymentMethods = methods;

  const refresh = async () => { if (student) await loadStudent(student); };
  const submitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student) return;
    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount <= 0) { toast.error('Enter a valid payment amount'); return; }
    if (amount > due + 0.000001) { toast.error(`Amount cannot exceed pending balance ${money(due)}`); return; }
    if (!form.methodId) { toast.error('Select a payment method'); return; }
    if (category === 'tuition' && (!selectedEnrollment || selectedEnrollment.status !== 'approved')) { toast.error('No approved enrollment selected for tuition payment'); return; }
    if (category === 'hostel' && (!hostel?.hostel_record_id || !selectedPeriod?.period_id)) { toast.error('No active hostel fee period found'); return; }
    if (category === 'exam' && !exam?.exam_fee_record_id) { toast.error('Exam fee record is not available for this student'); return; }
    const method = paymentMethods.find(m => String(m.id) === form.methodId);
    const printWindow = window.open('', '_blank', 'width=850,height=900');
    setSaving(true);
    try {
      let response: AnyRow;
      if (category === 'tuition') {
        response = await api.post('/payments', { student_id: student.id, enrollment_id: selectedEnrollment.id, payment_method_id: Number(form.methodId), amount, payment_date: form.paymentDate, transaction_reference: form.reference || null, notes: form.notes || null, payment_type: 'course_fee' });
      } else if (category === 'hostel') {
        response = await api.post(`/hostel/${hostel.hostel_record_id}/payments`, { period_id: selectedPeriod.period_id, amount, payment_date: form.paymentDate, payment_method: methodLabel(method), reference: form.reference || null, notes: form.notes || null });
      } else {
        response = await api.post(`/exam-fees/${exam.exam_fee_record_id}/payments`, { amount, payment_date: form.paymentDate, payment_method: methodLabel(method), reference: form.reference || null, notes: form.notes || null });
      }
      const saved = response.data.data || {};
      const paymentId = saved.payment_id || saved.id;
      if (!paymentId) throw new Error('Payment was saved but the server did not return its payment ID. Please check payment history before retrying.');
      const prefix = category === 'tuition' ? 'TU' : category === 'hostel' ? 'HB' : 'EX';
      const hostelPeriodPaid = Number(saved.paid_amount ?? (Number(selectedPeriod?.paid_amount || 0) + amount));
      const hostelPeriodPending = Number(saved.pending_balance ?? Math.max(0, due - amount));
      const hostelTotalOutstanding = Math.max(0,
        Number(hostelHistory?.summary?.total_pending || 0)
        - Number(selectedPeriod?.pending_balance || 0)
        + hostelPeriodPending
      );
      const receipt = {
        receiptNo: `NH-${prefix}-${form.paymentDate.replace(/-/g, '')}-${String(paymentId).padStart(6, '0')}`,
        student, category, amount, paymentDate: form.paymentDate, method: methodLabel(method),
        reference: form.reference, notes: form.notes, savedId: paymentId,
        totalPaid: category === 'hostel' ? hostelPeriodPaid : (category === 'tuition' ? tuitionPaid : examPaid) + amount,
        pending: category === 'hostel' ? hostelPeriodPending : Math.max(0, due - amount),
        hostelFee: Number(selectedPeriod?.hostel_fee || 0),
        messFee: Number(selectedPeriod?.mess_fee || 0),
        billAmount: Math.max(0, Number(selectedPeriod?.total_fee || 0) - Number(selectedPeriod?.discount || 0)),
        billMonth: selectedPeriod?.period_from || '',
        studentYear: studentYearLabel(student),
        totalOutstanding: hostelTotalOutstanding,
      };
      setLastReceipt(receipt);
      toast.success('Payment recorded successfully');
      setForm(f => ({ ...f, amount: '', reference: '', notes: '' }));
      await loadStudent(student);
      setLastReceipt(receipt);
      printReceipt(receipt, printWindow);
    } catch (err: any) { printWindow?.close(); toast.error(err.response?.data?.message || 'Payment failed'); }
    finally { setSaving(false); }
  };

  const printReceipt = (r: AnyRow, existingWindow?: Window | null) => {
    const w = existingWindow || window.open('', '_blank', 'width=420,height=760');
    if (!w) { toast.info('Allow pop-ups to print the receipt.'); return; }
    if (r.category === 'hostel') {
      const monthDate = String(r.billMonth || '');
      const billMonth = monthDate && /^\d{4}-\d{2}/.test(monthDate)
        ? new Date(`${monthDate.slice(0, 7)}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
        : (monthDate || '-');
      w.document.open();
      w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${html(r.receiptNo)}</title>
        <style>
          @page { size: 80mm auto; margin: 3mm; }
          * { box-sizing: border-box; }
          html, body { width: 74mm; margin: 0; padding: 0; background: #fff; color: #000; font-family: Arial, Helvetica, sans-serif; }
          body { font-size: 11px; line-height: 1.35; }
          .receipt { width: 72mm; margin: 0 auto; padding: 1mm 0 2mm; break-inside: avoid; page-break-inside: avoid; }
          .subtitle { text-align: center; font-size: 13px; font-weight: 700; letter-spacing: .35px; margin: 1mm 0 3mm; }
          .rule { border-top: 1px dashed #000; margin: 2.2mm 0; }
          .line { display: flex; gap: 2mm; align-items: flex-start; margin: 1.7mm 0; break-inside: avoid; page-break-inside: avoid; }
          .label { width: 25mm; flex: 0 0 25mm; }
          .value { flex: 1; min-width: 0; overflow-wrap: anywhere; font-weight: 700; text-align: left; }
          .amount { font-size: 15px; font-weight: 800; }
          .footer { text-align: center; margin-top: 3mm; font-size: 9px; line-height: 1.6; }
          @media screen { body { margin: 10px auto; } .receipt { border: 1px solid #ddd; padding: 4mm; } }
          @media print { html, body { width: 74mm; } .receipt { border: 0; padding: 0; } }
        </style></head><body><main class="receipt">
          <div class="subtitle">PAYMENT RECEIPT</div><div class="rule"></div>
          <div class="line"><span class="label">Bill No.</span><b class="value">${html(r.receiptNo)}</b></div>
          <div class="line"><span class="label">Bill Date</span><b class="value">${html(String(r.paymentDate || '').slice(0,10))}</b></div>
          <div class="line"><span class="label">Reg. No.</span><b class="value">${html(r.student?.student_id || r.student?.student_code || '-')}</b></div>
          <div class="line"><span class="label">Student Name</span><b class="value">${html(r.student?.full_name || '-')}</b></div>
          <div class="line"><span class="label">Fee Type</span><b class="value">${html(r.category === 'tuition' ? 'Tuition / Book Fee' : r.category === 'exam' ? 'Exam Fee' : 'Fee')}</b></div>
          <div class="line"><span class="label">Payment Mode</span><b class="value">${html(r.method || '-')}</b></div>
          <div class="line"><span class="label">Reference</span><b class="value">${html(r.reference || '-')}</b></div>
          <div class="rule"></div>
          <div class="line" style="margin-top:2.5mm"><span class="label">Bill Amt.</span><b class="value amount">${money(r.billAmount ?? r.amount)}</b></div>
          <div class="line"><span class="label">Total Paid</span><b class="value">${money(r.totalPaid)}</b></div>
          <div class="line"><span class="label">Balance Due</span><b class="value">${money(r.pending)}</b></div>
          <div class="rule"></div>
          <div class="footer">Computer generated receipt<br>Thank you</div>
        </main><script>window.onload=function(){setTimeout(function(){window.focus();window.print();},350);};</script></body></html>`);
      w.document.close();
      return;
    }
    w.document.open();
      w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${html(r.receiptNo)}</title>
        <style>
          @page{size:80mm auto;margin:3mm}
          *{box-sizing:border-box}
          html,body{width:74mm;margin:0;padding:0;background:#fff;color:#000;font-family:Arial,Helvetica,sans-serif}
          body{font-size:11px;line-height:1.4}
          .receipt{width:72mm;margin:0 auto;padding:1mm 0 3mm}
          .brand{text-align:center;font-size:17px;line-height:1.2;font-weight:800;letter-spacing:.45px;margin:1mm 0 2mm}
          .subtitle{text-align:center;font-size:12px;font-weight:700;letter-spacing:.3px;margin-bottom:4mm}
          .rule{border-top:1px dashed #000;margin:2.5mm 0}
          .line{display:flex;gap:2mm;align-items:flex-start;margin:2mm 0}
          .label{width:25mm;flex:0 0 25mm}
          .value{flex:1;overflow-wrap:anywhere;font-weight:700}
          .amount{font-size:15px;font-weight:800}
          .qr-wrap{text-align:center;margin:4mm auto 2mm;min-height:4mm}
          #payment-qr{display:flex;justify-content:center;align-items:center;min-height:34mm;margin:0 auto 2mm}
          #payment-qr img,#payment-qr canvas{width:31mm!important;height:31mm!important}
          .qr-note{font-size:9px;text-align:center}
          .footer{text-align:center;margin-top:4mm;font-size:10px;line-height:1.7}
          @media screen{body{margin:10px auto}.receipt{border:1px solid #ddd;padding:4mm}}
        </style></head><body><main class="receipt">
          <div class="brand">NALAM HEALTH CARE</div>
          <div class="subtitle">PAYMENT RECEIPT</div><div class="rule"></div>
          <div class="line"><span class="label">Bill No.</span><b class="value">${html(r.receiptNo)}</b></div>
          <div class="line"><span class="label">Bill Date</span><b class="value">${html(String(r.paymentDate || '').slice(0,10))}</b></div>
          <div class="line"><span class="label">Reg. No.</span><b class="value">${html(r.student?.student_id || r.student?.student_code || '-')}</b></div>
          <div class="line"><span class="label">Student Name</span><b class="value">${html(r.student?.full_name || '-')}</b></div>
          <div class="line"><span class="label">Fee Type</span><b class="value">${html(r.category === 'tuition' ? 'Tuition / Book Fee' : r.category === 'exam' ? 'Exam Fee' : 'Fee')}</b></div>
          <div class="line"><span class="label">Payment Mode</span><b class="value">${html(r.method || '-')}</b></div>
          <div class="line"><span class="label">Reference</span><b class="value">${html(r.reference || '-')}</b></div>
          <div class="rule"></div>
          <div class="line"><span class="label">Hostel Fee</span><b class="value">${money(r.hostelFee)}</b></div>
          <div class="line"><span class="label">Mess Fee</span><b class="value">${money(r.messFee)}</b></div>
          <div class="line" style="margin-top:3mm"><span class="label">Bill Amt.</span><b class="value amount">${money(r.billAmount)}</b></div>
          <div class="line"><span class="label">Total Paid</span><b class="value">${money(r.totalPaid)}</b></div>
          <div class="line"><span class="label">Balance Due</span><b class="value">${money(r.pending)}</b></div>
          <div class="rule"></div>
          <div class="footer">Computer generated receipt<br>Thank you</div>
        </main><script>window.onload=function(){setTimeout(function(){window.print();},350);};</script></body></html>`);
      w.document.close();
      return;
    w.document.open();
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${html(r.receiptNo)}</title>
      <style>
        @page{size:80mm auto;margin:3mm}
        *{box-sizing:border-box}
        html,body{width:74mm;margin:0;padding:0;background:#fff;color:#000;font-family:Arial,Helvetica,sans-serif}
        body{font-size:11px;line-height:1.35}
        .receipt{width:72mm;margin:0 auto;padding:1mm 0 3mm}
        h1{text-align:center;font-size:17px;letter-spacing:.3px;margin:1mm 0 3mm;font-weight:700}
        .subtitle{text-align:center;font-size:10px;margin-bottom:3mm}
        .rule{border-top:1px dashed #000;margin:2mm 0}
        .line{display:flex;gap:2mm;align-items:flex-start;margin:1.5mm 0}
        .label{width:25mm;flex:0 0 25mm}
        .value{flex:1;overflow-wrap:anywhere;font-weight:600}
        .bill{font-size:12px}
        .amount{font-size:15px;font-weight:700}
        .footer{text-align:center;margin-top:3mm;font-size:9px}
        @media screen{body{margin:10px auto}.receipt{border:1px solid #ddd;padding:4mm}}
      </style></head><body><main class="receipt">
      <div class="subtitle">PAYMENT RECEIPT</div><div class="rule"></div>
      <div class="line bill"><span class="label">Bill No.</span><b class="value">${html(r.receiptNo)}</b></div>
      <div class="line"><span class="label">Bill Date</span><b class="value">${html(String(r.paymentDate || '').slice(0,10))}</b></div>
      <div class="line"><span class="label">Reg. No.</span><b class="value">${html(r.student.student_id || '-')}</b></div>
      <div class="line"><span class="label">Student Name</span><b class="value">${html(r.student.full_name || '-')}</b></div>
      <div class="line"><span class="label">Fee Type</span><b class="value">${html(r.category === 'tuition' ? 'Tuition / Book Fee' : r.category === 'hostel' ? 'Hostel Fee' : 'Exam Fee')}</b></div>
      <div class="line"><span class="label">Payment Mode</span><b class="value">${html(r.method || '-')}</b></div>
      <div class="line"><span class="label">Reference</span><b class="value">${html(r.reference || '-')}</b></div>
      <div class="rule"></div>
      <div class="line"><span class="label">Bill Amt.</span><b class="value amount">${money(r.amount)}</b></div>
      <div class="line"><span class="label">Total Paid</span><b class="value">${money(r.totalPaid ?? r.amount)}</b></div>
      <div class="line"><span class="label">Balance Due</span><b class="value">${money(r.pending ?? 0)}</b></div>
      <div class="footer">Computer generated receipt<br>Thank you</div>
      </main>
      <script>window.onload=function(){setTimeout(function(){window.print();},300);};</script></body></html>`);
    w.document.close();
  };

  const openOverallHistory = async () => {
    setShowOverallHistory(true);
    setOverallLoading(true);
    try {
      const r = await api.get('/payments/overall-history');
      setOverallRows(r.data.data || []);
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Unable to load overall payment history');
    } finally { setOverallLoading(false); }
  };
  const overallFiltered = overallRows.filter(p => {
    const text = `${p.student_name || ''} ${p.student_code || ''}`.toLowerCase();
    const fee = String(p.fee_type || 'tuition').toLowerCase();
    return text.includes(overallSearch.toLowerCase()) && (!overallFeeType || fee.includes(overallFeeType));
  });

  const filtered = students.filter(s => `${s.full_name} ${s.student_id} ${s.mobile || ''}`.toLowerCase().includes(search.toLowerCase()));
  const history = category === 'tuition' ? tuitionPayments : category === 'hostel' ? (hostelHistory?.payments || []) : examPayments;

  return <div>
    {!student ? <>
      <div className="page-header">
        <div><h1 className="page-title">Payment Receipt</h1><p style={{ color: 'var(--text-muted)', marginTop: 4 }}>Select a student to view complete fee details and collect payments.</p></div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button className="btn btn-secondary" onClick={openOverallHistory}><FiClock /> Overall Payment History</button><button className="btn btn-primary" onClick={() => navigate('/new-admissions')}>Add Student</button></div>
      </div>
      {showOverallHistory && <div className="modal-overlay" onClick={() => setShowOverallHistory(false)}>
        <div className="modal" style={{ maxWidth: 1100, width: '96%', animation: 'paymentHistoryIn .18s ease-out' }} onClick={e => e.stopPropagation()}>
          <style>{`@keyframes paymentHistoryIn { from { opacity: 0; transform: translateY(8px) scale(.995); } to { opacity: 1; transform: translateY(0) scale(1); } } .payment-history-scroll { max-height: 68vh; overflow: auto; scroll-behavior: smooth; } .payment-history-scroll table tbody tr { transition: background-color .15s ease; } .payment-history-scroll table tbody tr:hover { background: rgba(99,102,241,.07); }`}</style>
          <div className="modal-header"><h2 className="modal-title">Overall Payment History</h2><button className="modal-close" onClick={() => setShowOverallHistory(false)}>×</button></div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
            <input className="form-control" style={{ maxWidth: 340 }} placeholder="Search student name / ID" value={overallSearch} onChange={e => setOverallSearch(e.target.value)} />
            <select className="form-control" style={{ maxWidth: 220 }} value={overallFeeType} onChange={e => setOverallFeeType(e.target.value)}><option value="">All Fee Types</option><option value="course">Tuition</option><option value="hostel">Hostel</option><option value="exam">Exam</option></select>
          </div>
          {overallLoading ? <p>Loading payment history...</p> : <div className="table-container payment-history-scroll"><table><thead><tr><th>Student Name</th><th>Student ID</th><th>Payment Date</th><th>Fee Type</th><th>Amount</th><th>Payment Method</th><th>Reference Number</th><th>Recorded By</th><th>Actions</th></tr></thead><tbody>
            {overallFiltered.map(p => <tr key={`${p.source}-${p.id}`}><td>{p.student_name || '-'}</td><td>{p.student_code || '-'}</td><td>{displayDate(p.payment_date)}</td><td>{p.fee_type || 'tuition'}</td><td>{money(p.amount)}</td><td>{p.payment_method || '-'}</td><td>{p.reference || '-'}</td><td>{p.recorded_by_name || '-'}</td><td style={{ whiteSpace: 'nowrap' }}><button className="btn btn-secondary btn-sm" title="Edit payment" onClick={() => { setEditingOverall(p); setOverallEditForm({ amount: String(p.amount), payment_date: String(p.payment_date || '').slice(0,10), payment_method: p.payment_method || 'cash', payment_method_id: p.payment_method_id ? String(p.payment_method_id) : '', reference: p.reference || '' }); }}><FiEdit2 /></button> <button className="btn btn-danger btn-sm" title="Delete payment" onClick={async () => { if (!window.confirm('Delete this payment record? The paid and pending totals will be recalculated.')) return; try { await api.delete(`/payments/overall-history/${p.source}/${p.id}`); toast.success('Payment deleted'); await openOverallHistory(); if (student) await loadStudent(student); } catch (e: any) { toast.error(e.response?.data?.message || 'Unable to delete payment'); } }}><FiTrash2 /></button></td></tr>)}
            {!overallFiltered.length && <tr><td colSpan={9} style={{ textAlign: 'center' }}>No payment records found</td></tr>}
          </tbody></table></div>}
          {editingOverall && <div className="modal-overlay" style={{ zIndex: 1200 }} onClick={() => setEditingOverall(null)}><div className="modal" style={{ maxWidth: 520 }} onClick={e => e.stopPropagation()}><div className="modal-header"><h3 className="modal-title">Edit Payment Record</h3><button className="modal-close" onClick={() => setEditingOverall(null)}>×</button></div><form onSubmit={async e => { e.preventDefault(); setOverallSaving(true); try { await api.put(`/payments/overall-history/${editingOverall.source}/${editingOverall.id}`, { amount: Number(overallEditForm.amount), payment_date: overallEditForm.payment_date, payment_method: overallEditForm.payment_method, payment_method_id: overallEditForm.payment_method_id || undefined, reference: overallEditForm.reference }); toast.success('Payment updated'); setEditingOverall(null); await openOverallHistory(); if (student) await loadStudent(student); } catch (err: any) { toast.error(err.response?.data?.message || 'Unable to update payment'); } finally { setOverallSaving(false); } }}><div className="form-group"><label className="form-label">Amount *</label><input className="form-control" type="number" min="0.01" step="0.01" required value={overallEditForm.amount} onChange={e => setOverallEditForm(f => ({ ...f, amount: e.target.value }))} /></div><div className="form-group"><label className="form-label">Payment Date *</label><input className="form-control" type="date" required value={overallEditForm.payment_date} onChange={e => setOverallEditForm(f => ({ ...f, payment_date: e.target.value }))} /></div>{editingOverall.source === 'payment' ? <div className="form-group"><label className="form-label">Payment Method *</label><select className="form-control" required value={overallEditForm.payment_method_id} onChange={e => setOverallEditForm(f => ({ ...f, payment_method_id: e.target.value }))}><option value="">Select method</option>{methods.map(m => <option key={m.id} value={m.id}>{methodLabel(m)}</option>)}</select></div> : <div className="form-group"><label className="form-label">Payment Method</label><select className="form-control" value={overallEditForm.payment_method} onChange={e => setOverallEditForm(f => ({ ...f, payment_method: e.target.value }))}><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank">Bank</option></select></div>}<div className="form-group"><label className="form-label">Reference Number</label><input className="form-control" value={overallEditForm.reference} onChange={e => setOverallEditForm(f => ({ ...f, reference: e.target.value }))} /></div><div className="form-actions"><button type="button" className="btn btn-secondary" onClick={() => setEditingOverall(null)}>Cancel</button><button type="submit" className="btn btn-primary" disabled={overallSaving}>{overallSaving ? 'Saving...' : 'Save Changes'}</button></div></form></div></div>}
        </div>
      </div>}
      <div className="card" style={{ padding: 18 }}>
        <h3 style={{ marginTop: 0 }}>Students</h3>
        <div style={{ position: 'relative', marginBottom: 12, maxWidth: 460 }}>
          <FiSearch style={{ position: 'absolute', left: 10, top: 12, color: 'var(--text-muted)' }} />
          <input className="form-control" style={{ paddingLeft: 34 }} placeholder="Search name / ID / mobile" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        {loading ? <p>Loading students...</p> : <div className="table-container">
          <table><thead><tr><th>Student Name</th><th>Student ID</th><th>Mobile</th><th>Action</th></tr></thead>
            <tbody>{filtered.map(s => <tr key={s.id}>
              <td style={{ fontWeight: 650 }}>{s.full_name}</td><td>{s.student_id || '-'}</td><td>{s.mobile || '-'}</td>
              <td><button className="btn btn-primary btn-sm" onClick={() => loadStudent(s)}>View Fee Details</button></td>
            </tr>)}
            {!filtered.length && <tr><td colSpan={4} className="empty-state">No students found</td></tr>}</tbody>
          </table>
        </div>}
      </div>
    </> : <>
      <div className="page-header" style={{ alignItems: 'center', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button className="btn btn-secondary" onClick={() => { setStudent(null); setLastReceipt(null); setPeriodId(''); }}><FiArrowLeft /> Back to Students</button>
          <div><h1 className="page-title">Student Fee Details</h1><p style={{ color: 'var(--text-muted)', marginTop: 4 }}>Complete fee records, payment collection and payment history.</p></div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button className="btn btn-primary" onClick={() => navigate('/new-admissions')}>Add Student</button></div>
      </div>
      {detailLoading ? <div className="card" style={{ padding: 40 }}>Loading fee details...</div> : <>
        <div className="card" style={{ padding: 18, marginBottom: 16 }}><h2 style={{ margin: 0 }}>{student.full_name}</h2><p style={{ color: 'var(--text-muted)', margin: '5px 0 0' }}>{student.student_id} · {student.course_name || '-'} · {student.mobile || '-'}</p></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 12, marginBottom: 16 }}>{[{ title: 'Tuition / Book Fees', total: tuitionTotal, paid: tuitionPaid, pending: tuitionPending }, { title: 'Hostel Fees', total: hostelTotal, paid: hostelPaid, pending: hostelPending }, { title: 'Exam Fees', total: examTotal, paid: examPaid, pending: examPending }].map(x => <div className="card" key={x.title} style={{ padding: 15 }}><b>{x.title}</b><div style={{ marginTop: 12, fontSize: 13, color: 'var(--text-muted)' }}>Total: {money(x.total)}</div><div style={{ fontSize: 13, color: '#16a34a' }}>Paid: {money(x.paid)}</div><div style={{ fontSize: 13, color: '#dc2626', fontWeight: 700 }}>Pending: {money(x.pending)}</div></div>)}</div>
        <div className="card" style={{ padding: 18, marginBottom: 16 }}><h3 style={{ marginTop: 0 }}>Hostel month-wise details</h3>{hostelHistory ? <><div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 10, fontSize: 13 }}><span>Total: <b>{money(hostelTotal)}</b></span><span>Paid: <b style={{ color: '#16a34a' }}>{money(hostelPaid)}</b></span><span>Pending: <b style={{ color: '#dc2626' }}>{money(hostelPending)}</b></span></div><div className="table-container"><table><thead><tr><th>Month / Period</th><th>Hostel + Mess</th><th>Paid</th><th>Pending</th></tr></thead><tbody>{periods.map((p: AnyRow) => <tr key={p.period_id}><td>{p.period_from} to {p.period_to}</td><td>{money(Number(p.total_fee || 0) - Number(p.discount || 0))}</td><td>{money(p.paid_amount)}</td><td>{money(p.pending_balance)}</td></tr>)}</tbody></table></div></> : <p style={{ color: 'var(--text-muted)' }}>No hostel fee record for this student.</p>}</div>
        <div className="card" style={{ padding: 18, marginBottom: 16 }}><h3 style={{ marginTop: 0 }}>Collect Payment</h3><div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>{([['tuition','Tuition / Book'],['hostel','Hostel'],['exam','Exam']] as const).map(([v,label]) => <button key={v} className={`btn ${category === v ? 'btn-primary' : 'btn-secondary'}`} onClick={() => { setCategory(v); setForm(f => ({ ...f, amount: '' })); }}>{label}</button>)}</div><div style={{ marginBottom: 12, fontWeight: 700 }}>Pending Balance: <span style={{ color: due > 0 ? '#dc2626' : '#16a34a' }}>{money(due)}</span></div>
          <form onSubmit={submitPayment}>{category === 'tuition' && enrollments.length > 0 && <div className="form-group"><label className="form-label">Course / Enrollment *</label><select className="form-control" value={selectedEnrollmentId} onChange={e => setSelectedEnrollmentId(e.target.value)}>{enrollments.map(en => <option key={en.id} value={en.id} disabled={en.status !== 'approved'}>{en.course_name || 'Course'} · {en.status} · Pending {money(en.balance_amount)}</option>)}</select></div>}<div className="form-grid"><div className="form-group"><label className="form-label">Amount *</label><input className="form-control" type="number" min="0.01" step="0.01" max={due} value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} placeholder="Enter partial/full amount" required disabled={due <= 0} /></div><div className="form-group"><label className="form-label">Payment Method *</label><select className="form-control" value={form.methodId} onChange={e => setForm(f => ({ ...f, methodId: e.target.value }))} required><option value="">Select method</option>{methods.map(m => <option key={m.id} value={m.id}>{methodLabel(m)}</option>)}</select></div><div className="form-group"><label className="form-label">Payment Date *</label><input className="form-control" type="date" value={form.paymentDate} onChange={e => setForm(f => ({ ...f, paymentDate: e.target.value }))} required /></div><div className="form-group"><label className="form-label">Transaction / Reference No.</label><input className="form-control" value={form.reference} onChange={e => setForm(f => ({ ...f, reference: e.target.value }))} /></div></div>{category === 'hostel' && periods.length > 0 && <div className="form-group"><label className="form-label">Hostel Fee Month *</label><select className="form-control" value={periodId || String(selectedPeriod?.period_id || '')} onChange={e => setPeriodId(e.target.value)}>{periods.map((p: AnyRow) => <option key={p.period_id} value={p.period_id} disabled={Number(p.pending_balance || 0) <= 0}>{p.period_from} – {p.period_to} · Pending {money(p.pending_balance)}</option>)}</select></div>}<div className="form-group"><label className="form-label">Notes</label><textarea className="form-control" rows={2} value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} /></div><button className="btn btn-primary" type="submit" disabled={saving || due <= 0 || !methods.length}><FiCreditCard /> {saving ? 'Saving...' : 'Collect Payment & Print Receipt'}</button>{!methods.length && <p style={{ color: '#dc2626' }}>No enabled payment methods. Add one under Settings → Payment Methods.</p>}</form>
        </div>
        <div className="card" style={{ padding: 18 }}><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}><div><h3 style={{ margin: 0 }}>Payment History – {category === 'tuition' ? 'Tuition / Book' : category === 'hostel' ? 'Hostel' : 'Exam'}</h3><small style={{ color: 'var(--text-muted)' }}>Audit trail of every recorded payment for this fee category.</small></div>{lastReceipt && <button className="btn btn-secondary btn-sm" onClick={() => printReceipt(lastReceipt)}><FiPrinter /> Reprint Receipt</button>}</div><div className="table-container" style={{ marginTop: 12 }}><table><thead><tr><th>Date</th><th>Amount</th><th>Method</th><th>Reference</th><th>Recorded By</th><th>Print</th></tr></thead><tbody>{history.map((p: AnyRow) => <tr key={p.id}><td>{String(p.payment_date || '').slice(0,10)}</td><td>{money(p.amount)}</td><td>{p.method_type || p.payment_method || '-'}</td><td>{p.transaction_reference || p.reference || '-'}</td><td>{p.recorded_by_name || '-'}</td><td><button className="btn btn-secondary btn-sm" onClick={() => {
                const paymentPeriod = category === 'hostel' ? periods.find((item: AnyRow) => String(item.period_id) === String(p.period_id)) : null;
                printReceipt({
                  receiptNo: `NH-${category === 'tuition' ? 'TU' : category === 'hostel' ? 'HB' : 'EX'}-${String(p.payment_date || '').slice(0,10).replace(/-/g, '')}-${String(p.id).padStart(6, '0')}`,
                  student, category, amount: p.amount,
                  totalPaid: category === 'tuition' ? tuitionPaid : category === 'hostel' ? Number(paymentPeriod?.paid_amount || 0) : examPaid,
                  pending: category === 'tuition' ? tuitionPending : category === 'hostel' ? Number(paymentPeriod?.pending_balance || 0) : examPending,
                  paymentDate: p.payment_date, method: p.method_type || p.payment_method || '-', reference: p.transaction_reference || p.reference, notes: p.notes,
                  hostelFee: Number(paymentPeriod?.hostel_fee || 0), messFee: Number(paymentPeriod?.mess_fee || 0),
                  billAmount: Math.max(0, Number(paymentPeriod?.total_fee || 0) - Number(paymentPeriod?.discount || 0)),
                  billMonth: paymentPeriod?.period_from || p.period_from || '',
                  studentYear: studentYearLabel(student),
                  totalOutstanding: hostelPending,
                });
              }}><FiPrinter /> Print</button></td></tr>)}{!history.length && <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No payment history</td></tr>}</tbody></table></div></div>
      </>}
    </>}
  </div>;
};

export default PaymentReceipt;
