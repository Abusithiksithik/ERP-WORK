const q = require('./queries');

const FALLBACK = "I can only help with Nalam Academy ERP information. Please ask about students, student fees, pending fees, paid fees, or courses.";
const FEE_ROLES = new Set(['super_admin', 'admin', 'incharge']);
const STUDENT_ROLES = new Set(['super_admin', 'admin', 'incharge', 'teacher']);

function money(value) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value || 0));
}
function dateNow() {
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeZone: 'Asia/Kolkata' }).format(new Date());
}
function timeNow() {
  return new Intl.DateTimeFormat('en-IN', { timeStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(new Date());
}
function cleanQuestion(value) {
  return String(value || '').trim().replace(/\s+/g, ' ').slice(0, 300);
}
function extractName(question) {
  let text = question.toLowerCase();
  const remove = [
    'this month','last month','indha maasam','intha maasam','maasam','today','yesterday','all students','all student','student list','students list',
    'show me','show','find','search','tell me','give me','please','details','detail','profile',
    'student','students','course','courses','batch','batches','fee','fees','paid','payment','payments',
    'pending','balance','due','dues','outstanding','collection','how much','what is','what are',
    'list','count','total','amount','status','admission','date','of','for','the','a','an','and',
    'in','on','at','my','all','me','is','are','who','has','have','ku','oda','pathi','enna',
    'evlo','evalo','yaaru','iruku','irukku','iruka','irukkuma','irukaa','solu','sollu','details ah','venum','ah','nu','la','da','ma','kattina','katina'
  ];
  for (const word of remove) text = text.replace(new RegExp(`\\b${word.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')}\\b`, 'gi'), ' ');
  return text.replace(/[^a-z0-9\s-]/gi, ' ').replace(/\s+/g, ' ').trim();
}
function isGreeting(text) {
  return /^(hi(?:\s+hi)?|hello|hey|good morning|good afternoon|good evening|vanakkam|வணக்கம்)[!. ]*$/i.test(text);
}
function table(rows, columns) {
  if (!rows.length) return 'No matching records found.';
  const header = columns.map(c => c.label).join(' | ');
  const divider = columns.map(() => '---').join(' | ');
  const body = rows.map(row => columns.map(c => String(c.value(row) ?? '-').replace(/\|/g, '/')).join(' | ')).join('\n');
  return `${header}\n${divider}\n${body}`;
}

async function answer(rawQuestion, user) {
  const question = cleanQuestion(rawQuestion);
  if (!question) return { text: 'Please type an Academy-related question.' };
  if (isGreeting(question)) return { text: `Hello ${user.full_name}! Welcome to Nalam Academy Assistant. Ask me about students, fees, pending balances, or courses.` };
  if (/\b(what date|what is (today'?s )?date|today'?s date|date today|today date|innaiki date|indru date)\b/i.test(question)) {
    return { text: `Today is ${dateNow()} (India Standard Time).` };
  }
  if (/\b(what time|current time|time now|now time|time is it)\b/i.test(question)) {
    return { text: `Current time: ${timeNow()} (India Standard Time).` };
  }
  if (/\b(who are you|your name|what is your name)\b/i.test(question)) {
    return { text: 'I am Nalam Academy Assistant. I can answer only questions about Academy students, fees, and courses.' };
  }

  const wantsFee = /\b(fee|fees|paid|payment|payments|pending|balance|due|dues|outstanding|collection)\b/i.test(question)
    || /(கட்டணம்|பணம்|செலுத்த|பாக்கி)/.test(question);
  const wantsCourse = /\b(course|courses|course list|course details)\b/i.test(question)
    || /(பாடப்பிரிவு|கோர்ஸ்)/.test(question);
  const wantsCount = /\b(how many|student count|total students?|count students|number of students)\b/i.test(question)
    || /(எத்தனை மாணவர்கள்|மாணவர் எண்ணிக்கை)/.test(question);
  const wantsList = /\b(all students|all student|student list|students list|list students|show students)\b/i.test(question);
  const name = extractName(question);

  if (wantsFee && !FEE_ROLES.has(user.role)) {
    return { text: 'Fee and payment information is available only to Super Admin, Admin, and Incharge accounts.' };
  }
  if (wantsFee && /\b(monthly collection|this month collection|total collection|collection this month)\b/i.test(question)) {
    const summary = await q.monthlyCollection();
    return { text: `This month's verified tuition collection: ${money(summary.amount)}\nVerified payments: ${summary.payment_count}` };
  }
  if (wantsFee && /\b(pending fee students|who has pending|who have pending|students with pending|pending fees list|outstanding students|all students pending fees)\b/i.test(question)) {
    const rows = await q.pendingFeeStudents(40);
    return { text: `Students with outstanding approved-course balances (up to 40):\n\n${table(rows, [
      { label: 'Student ID', value: r => r.student_id },
      { label: 'Student', value: r => r.full_name },
      { label: 'Course', value: r => r.course_name },
      { label: 'Pending', value: r => money(r.pending_amount) }
    ])}` };
  }
  if (wantsFee && name) {
    const matches = await q.findStudents(name, 8);
    if (!matches.length) return { text: `I couldn't find an active student matching "${name}". Please check the spelling or use the Student ID.` };
    if (matches.length > 1 && !matches.some(s => s.full_name.toLowerCase() === name.toLowerCase() || s.student_id.toLowerCase() === name.toLowerCase())) {
      return { text: `I found more than one student matching "${name}". Please ask with the student's full name or Student ID:\n\n${table(matches, [
        { label: 'Student ID', value: r => r.student_id }, { label: 'Name', value: r => r.full_name }, { label: 'Course', value: r => r.course_name }
      ])}` };
    }
    const student = matches.find(s => s.full_name.toLowerCase() === name.toLowerCase() || s.student_id.toLowerCase() === name.toLowerCase()) || matches[0];
    const fee = await q.getStudentFeeSummary(student.id);
    return { text: `Fee summary for ${student.full_name} (${student.student_id})\nCourse: ${student.course_name || '-'}\n\nVerified paid this month: ${money(fee.paid_this_month)}\nVerified paid overall: ${money(fee.paid_total)}\nCurrent pending balance: ${money(fee.pending_total)}\nTotal payable after discount: ${money(fee.payable_total)}\n\nPending balance is calculated from approved enrollments after discounts, minus verified payments. Pending/rejected payment entries are not counted as paid.` };
  }
  if (wantsFee) return { text: 'Please include a student name or Student ID, or ask “show pending fee students” / “this month collection”.' };

  if (wantsCourse && name && STUDENT_ROLES.has(user.role)) {
    const matches = await q.findStudents(name, 8);
    if (matches.length === 1 || matches.some(s => s.full_name.toLowerCase() === name.toLowerCase() || s.student_id.toLowerCase() === name.toLowerCase())) {
      const student = matches.find(s => s.full_name.toLowerCase() === name.toLowerCase() || s.student_id.toLowerCase() === name.toLowerCase()) || matches[0];
      return { text: `Course details for ${student.full_name} (${student.student_id})\nCourse: ${student.course_name || '-'}\nBatch: ${student.batch_name || '-'}` };
    }
    if (matches.length > 1) {
      return { text: `More than one student matches "${name}". Please use the full name or Student ID:\n\n${table(matches, [
        { label: 'Student ID', value: r => r.student_id }, { label: 'Name', value: r => r.full_name }, { label: 'Course', value: r => r.course_name }
      ])}` };
    }
  }
  if (wantsCourse) {
    const rows = await q.listCourses();
    return { text: `Active Nalam Academy courses:\n\n${table(rows, [
      { label: 'Course', value: r => r.course_name },
      { label: 'Duration', value: r => r.duration },
      { label: 'Course Fee', value: r => r.is_free ? 'Free' : money(r.fee_amount) },
      { label: 'Students', value: r => r.student_count }
    ])}` };
  }
  if (wantsCount) {
    if (!STUDENT_ROLES.has(user.role)) return { text: 'Student information is not available for this account.' };
    const count = await q.countStudents();
    return { text: `There are ${count} active students in Nalam Academy.` };
  }
  if (wantsList) {
    if (!STUDENT_ROLES.has(user.role)) return { text: 'Student information is not available for this account.' };
    const rows = await q.listStudents(40);
    return { text: `Active student list (first ${rows.length}; maximum 40 per answer):\n\n${table(rows, [
      { label: 'Student ID', value: r => r.student_id },
      { label: 'Student', value: r => r.full_name },
      { label: 'Course', value: r => r.course_name },
      { label: 'Batch', value: r => r.batch_name },
      { label: 'Status', value: r => r.status }
    ])}` };
  }

  // Treat remaining student-detail questions as a name lookup, not as a general AI prompt.
  if (name && STUDENT_ROLES.has(user.role)) {
    const matches = await q.findStudents(name, 8);
    if (matches.length === 1 || matches.some(s => s.full_name.toLowerCase() === name.toLowerCase() || s.student_id.toLowerCase() === name.toLowerCase())) {
      const student = matches.find(s => s.full_name.toLowerCase() === name.toLowerCase() || s.student_id.toLowerCase() === name.toLowerCase()) || matches[0];
      const details = await q.getStudentDetails(student.id);
      return { text: `Student details\nName: ${details.full_name}\nStudent ID: ${details.student_id}\nCourse: ${details.course_name || '-'}\nBatch: ${details.batch_name || '-'}\nAdmission date: ${details.admission_date ? new Date(details.admission_date).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : '-'}\nStatus: ${details.status}` };
    }
    if (matches.length > 1) {
      return { text: `More than one student matches "${name}". Please use the full name or Student ID:\n\n${table(matches, [
        { label: 'Student ID', value: r => r.student_id }, { label: 'Name', value: r => r.full_name }, { label: 'Course', value: r => r.course_name }
      ])}` };
    }
  }

  return { text: FALLBACK };
}

module.exports = { answer, FALLBACK };
