// ROLL CALL - ATTENDANCE SYSTEM
// All data is saved in the browser using localStorage.

const DATA_KEY = "rollcall_db";
const SESSION_KEY = "rollcall_session";
const STATUSES = ["present", "absent", "late", "excused"];
const PAGES = ["dashboard", "students", "classes", "attendance", "records", "reports", "backup", "settings"];

let data = loadData();
let editingStudent = null;   // index of the student being edited (null = adding)
let editingClass = null;     // index of the class being edited (null = creating)
let currentPage = "dashboard";
let marks = {};            // attendance being marked: { studentId: {status, note} }
let reportType = "weekly";
let reportRows = [];


// ---------- SAVING AND LOADING ----------

function newData() {
    return {
        user: { username: "lecturer", password: "admin123", name: "Lecturer", email: "" },
        classes: [],
        students: [],
        records: [],
        dark: false
    };
}

function loadData() {
    try {
        const saved = JSON.parse(localStorage.getItem(DATA_KEY));
        if (saved && saved.user) {
            saved.classes = saved.classes || [];
            saved.students = saved.students || [];
            saved.records = saved.records || [];
            return fixData(saved);
        }
    } catch (error) {}
    return newData();
}

// Older saved data had one classId per student and no class on records.
// This turns it into the new format: students have classIds (a list), records have a classId.
function fixData(d) {
    d.students.forEach(function (s) {
        if (!Array.isArray(s.classIds)) {
            s.classIds = s.classId ? [s.classId] : [];
        }
        delete s.classId;
    });
    d.records.forEach(function (r) {
        if (r.classId === undefined) {
            const s = d.students.find(x => x.id === r.sid);
            r.classId = s && s.classIds[0] ? s.classIds[0] : "";
        }
    });
    return d;
}

function saveData() {
    localStorage.setItem(DATA_KEY, JSON.stringify(data));
}


// ---------- SMALL HELPERS ----------

function $(id) {
    return document.getElementById(id);
}

// makes text safe to put inside HTML
function esc(text) {
    return String(text ?? "").replace(/[&<>"']/g, function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
}

function capital(word) {
    return word.charAt(0).toUpperCase() + word.slice(1);
}

let toastTimer;
function toast(message) {
    $("toast").textContent = message;
    $("toast").classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
        $("toast").classList.remove("show");
    }, 2500);
}

function pad(n) {
    return n < 10 ? "0" + n : "" + n;
}

function formatDate(date) {
    return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
}

function today() {
    return formatDate(new Date());
}

function toDate(text) {
    return new Date(text + "T00:00:00");
}

function addDays(date, days) {
    const result = new Date(date);
    result.setDate(result.getDate() + days);
    return result;
}

function getMonday(text) {
    const date = toDate(text);
    return addDays(date, -((date.getDay() + 6) % 7));
}

function findClass(id) {
    return data.classes.find(c => c.id === id);
}

function findStudent(id) {
    return data.students.find(s => s.id === id);
}

function classNameOf(id) {
    const c = findClass(id);
    return c ? c.name : "—";
}

// all class names of a student, like "Web Application, Python"
function classNamesOf(student) {
    const names = student.classIds.map(classNameOf).filter(name => name !== "—");
    return names.length ? names.join(", ") : "—";
}

function recordsOf(studentId) {
    return data.records.filter(r => r.sid === studentId);
}

// count how many present / absent / late / excused
function countStatus(list) {
    const total = { present: 0, absent: 0, late: 0, excused: 0 };
    list.forEach(function (item) {
        if (total[item.status] !== undefined) total[item.status]++;
    });
    return total;
}

// attendance percentage (present + late). Returns null when there are no records.
function percent(list) {
    if (list.length === 0) return null;
    const c = countStatus(list);
    return Math.round((c.present + c.late) / list.length * 100);
}

function percentText(p) {
    return p === null ? "–" : p + "%";
}

// refill a <select> but keep the chosen value
function fillSelect(id, html) {
    const select = $(id);
    const old = select.value;
    select.innerHTML = html;
    select.value = old;
    if (select.value !== old) select.selectedIndex = 0;
}

function classOptions(firstText) {
    let html = `<option value="">${firstText}</option>`;
    data.classes.forEach(function (c) {
        html += `<option value="${esc(c.id)}">${esc(c.name)}</option>`;
    });
    return html;
}

function studentOptions(firstText) {
    let html = `<option value="">${firstText}</option>`;
    data.students.forEach(function (s) {
        html += `<option value="${esc(s.id)}">${esc(s.name)} (${esc(s.id)})</option>`;
    });
    return html;
}

function showEmpty(id, hasItems) {
    $(id).style.display = hasItems ? "none" : "block";
}

function statusPill(status) {
    return `<span class="pill ${status}">${capital(status)}</span>`;
}


// ---------- PAGES ----------

function showPage(name) {
    currentPage = name;
    PAGES.forEach(function (page) {
        $("page-" + page).classList.toggle("hidden", page !== name);
    });
    document.querySelectorAll(".menu a").forEach(function (link) {
        link.classList.toggle("active", link.dataset.page === name);
    });
    refresh();
    if (name === "attendance") loadMarks();
}

// redraw everything with the latest data
function refresh() {
    renderDashboard();
    renderStudents();
    renderClasses();
    renderRecords();
    fillSelect("markClass", classOptions("Select class"));
    fillSelect("repClass", classOptions("Select class"));
    fillSelect("repStudent", studentOptions("Select student"));
    if (currentPage === "reports") makeReport();
}


// ---------- LOGIN ----------

function login() {
    const typed = $("loginUser").value.trim().toLowerCase();
    const password = $("loginPass").value;
    const user = data.user;

    const nameOk = typed === user.username.toLowerCase() ||
                   (user.email && typed === user.email.toLowerCase());

    if (!nameOk || password !== user.password) {
        $("loginError").textContent = "Wrong username or password.";
        $("loginError").classList.remove("hidden");
        return;
    }

    // "Remember me" keeps you logged in after closing the browser
    if ($("loginRemember").checked) {
        localStorage.setItem(SESSION_KEY, "1");
    } else {
        sessionStorage.setItem(SESSION_KEY, "1");
    }

    $("loginPass").value = "";
    $("loginError").classList.add("hidden");
    enterApp();
}

function enterApp() {
    $("loginPage").classList.add("hidden");
    $("app").classList.remove("hidden");
    showSidebarUser();
    showPage("dashboard");
}

function showSidebarUser() {
    const name = data.user.name || data.user.username;
    $("sidebarName").textContent = name;
    $("sidebarUser").textContent = data.user.username;
    $("avatar").textContent = name.slice(0, 2).toUpperCase();
}

function logout() {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
    $("app").classList.add("hidden");
    $("loginPage").classList.remove("hidden");
}

function toggleShowPassword() {
    const hidden = $("loginPass").type === "password";
    $("loginPass").type = hidden ? "text" : "password";
    $("showBtn").textContent = hidden ? "Hide" : "Show";
}


// ---------- DASHBOARD ----------

function renderDashboard() {
    const t = today();
    const todayRecords = data.records.filter(r => r.date === t);
    const c = countStatus(todayRecords);

    $("dashDate").textContent = new Date().toLocaleDateString(undefined, {
        weekday: "long", year: "numeric", month: "long", day: "numeric"
    });
    $("totalStudents").textContent = data.students.length;
    $("totalClasses").textContent = data.classes.length;
    $("presentToday").textContent = c.present;
    $("absentToday").textContent = c.absent;
    $("lateToday").textContent = c.late;
    $("overall").textContent = percentText(percent(data.records));

    // weekly chart (Monday to Friday of this week)
    const monday = getMonday(t);
    const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri"];
    let chart = "";
    dayNames.forEach(function (name, i) {
        const day = formatDate(addDays(monday, i));
        const p = percent(data.records.filter(r => r.date === day));
        const height = p === null ? 2 : p;
        chart += `<div class="col">
                    <span>${p === null ? "" : p + "%"}</span>
                    <div class="bar" style="height:${height}px"></div>
                    <span>${name}</span>
                  </div>`;
    });
    $("weekChart").innerHTML = chart;

    // students below 75%
    let alerts = "";
    data.students.forEach(function (s) {
        const p = percent(recordsOf(s.id));
        if (p !== null && p < 75) {
            alerts += `<p class="error">${esc(s.name)} — ${p}%</p>`;
        }
    });
    $("alertList").innerHTML = alerts || `<p class="empty">No alerts</p>`;

    // today's table
    let rows = "";
    data.classes.forEach(function (k, index) {
        const cc = countStatus(todayRecords.filter(r => r.classId === k.id));
        rows += `<tr>
                    <td>${esc(k.name)}</td>
                    <td>${esc(k.teacher)}</td>
                    <td>${cc.present}</td>
                    <td>${cc.absent}</td>
                    <td>${cc.late}</td>
                    <td><button class="btn small" data-action="register" data-index="${index}">Register</button></td>
                 </tr>`;
    });
    $("dashClasses").innerHTML = rows;
    showEmpty("dashEmpty", data.classes.length > 0);
}

function openRegister(classIndex) {
    showPage("attendance");
    $("markClass").value = data.classes[classIndex].id;
    loadMarks();
}


// ---------- STUDENTS ----------

function renderStudents() {
    const count = data.students.length;
    $("studentCount").textContent = count + " registered student" + (count === 1 ? "" : "s");
    renderClassChecks();

    const search = $("stuSearch").value.trim().toLowerCase();
    let rows = "";
    let shown = 0;

    data.students.forEach(function (s, index) {
        const text = (s.name + " " + s.id + " " + classNamesOf(s)).toLowerCase();
        if (search && !text.includes(search)) return;
        shown++;
        rows += `<tr>
                    <td>${esc(s.id)}</td>
                    <td>${esc(s.name)}</td>
                    <td>${esc(classNamesOf(s))}</td>
                    <td>${percentText(percent(recordsOf(s.id)))}</td>
                    <td>
                        <button class="btn small" data-action="edit-student" data-index="${index}">Edit</button>
                        <button class="btn small delete" data-action="delete-student" data-index="${index}">Delete</button>
                    </td>
                 </tr>`;
    });

    $("studentBody").innerHTML = rows;
    showEmpty("studentEmpty", shown > 0);
    $("studentEmpty").textContent = count ? "No matching students" : "No students yet";
}

// the class checkboxes in the student form (keeps the ticks when redrawn)
function renderClassChecks() {
    const ticked = getTickedClasses();
    let html = "";
    data.classes.forEach(function (c) {
        const checked = ticked.includes(c.id) ? "checked" : "";
        html += `<label><input type="checkbox" value="${esc(c.id)}" ${checked}> ${esc(c.name)}</label>`;
    });
    $("stuClasses").innerHTML = html || "<span>No classes yet</span>";
    updateClassText();
}

// the text shown on the dropdown: the ticked class names
function updateClassText() {
    const names = getTickedClasses().map(classNameOf);
    $("stuClassText").textContent = names.length ? names.join(", ") : "Select classes";
}

function getTickedClasses() {
    const boxes = $("stuClasses").querySelectorAll("input:checked");
    return Array.from(boxes).map(box => box.value);
}

function tickClasses(ids) {
    $("stuClasses").querySelectorAll("input").forEach(function (box) {
        box.checked = ids.includes(box.value);
    });
    updateClassText();
}

// adds a new student, or saves the changes when editing
function saveStudent() {
    const id = $("stuId").value.trim();
    const name = $("stuName").value.trim();
    const classIds = getTickedClasses();

    if (!id || !name) { toast("Enter a student ID and full name"); return; }

    if (editingStudent !== null) {
        data.students[editingStudent].name = name;
        data.students[editingStudent].classIds = classIds;
        toast("Student updated");
    } else {
        if (findStudent(id)) { toast("That student ID already exists"); return; }
        data.students.push({ id: id, name: name, classIds: classIds });
        toast("Student added");
    }

    saveData();
    resetStudentForm();
    refresh();
}

// fill the form with the student's details so they can be changed
function editStudent(index) {
    const s = data.students[index];
    editingStudent = index;

    $("stuId").value = s.id;
    $("stuId").readOnly = true;      // the ID can't change because records use it
    $("stuName").value = s.name;
    tickClasses(s.classIds);

    $("stuFormTitle").textContent = "Edit student";
    $("addStudentBtn").textContent = "Save changes";
    $("cancelStudentBtn").classList.remove("hidden");
    $("stuName").focus();
    $("stuName").scrollIntoView({ behavior: "smooth", block: "center" });
}

function resetStudentForm() {
    editingStudent = null;
    $("stuId").value = "";
    $("stuId").readOnly = false;
    $("stuName").value = "";
    tickClasses([]);

    $("stuFormTitle").textContent = "Add a new student";
    $("addStudentBtn").textContent = "Add student";
    $("cancelStudentBtn").classList.add("hidden");
}

function deleteStudent(index) {
    if (!confirm("Delete this student and their attendance records?")) return;
    const id = data.students[index].id;
    data.students.splice(index, 1);
    data.records = data.records.filter(r => r.sid !== id);
    saveData();
    resetStudentForm();
    refresh();
}


// ---------- CLASSES ----------

function renderClasses() {
    let rows = "";
    data.classes.forEach(function (k, index) {
        const total = data.students.filter(s => s.classIds.includes(k.id)).length;
        rows += `<tr>
                    <td>${esc(k.name)}</td>
                    <td>${esc(k.teacher)}</td>
                    <td>${total}</td>
                    <td>
                        <button class="btn small" data-action="edit-class" data-index="${index}">Edit</button>
                        <button class="btn small delete" data-action="delete-class" data-index="${index}">Delete</button>
                    </td>
                 </tr>`;
    });
    $("classBody").innerHTML = rows;
    showEmpty("classEmpty", data.classes.length > 0);
}

// creates a new class, or saves the changes when editing
function saveClass() {
    const name = $("className").value.trim();
    const teacher = $("classTeacher").value.trim();

    if (!name) { toast("Enter a class name"); return; }

    // the same name is not allowed twice (except for the class being edited)
    const nameUsed = data.classes.some(function (c, index) {
        return c.name.toLowerCase() === name.toLowerCase() && index !== editingClass;
    });
    if (nameUsed) { toast("That class already exists"); return; }

    if (editingClass !== null) {
        data.classes[editingClass].name = name;
        data.classes[editingClass].teacher = teacher || "—";
        toast("Class updated");
    } else {
        data.classes.push({ id: "c" + Date.now(), name: name, teacher: teacher || "—" });
        toast("Class created");
    }

    saveData();
    resetClassForm();
    refresh();
}

// fill the form with the class details so they can be changed
function editClass(index) {
    const k = data.classes[index];
    editingClass = index;

    $("className").value = k.name;
    $("classTeacher").value = k.teacher === "—" ? "" : k.teacher;

    $("classFormTitle").textContent = "Edit class";
    $("addClassBtn").textContent = "Save changes";
    $("cancelClassBtn").classList.remove("hidden");
    $("className").focus();
    $("className").scrollIntoView({ behavior: "smooth", block: "center" });
}

function resetClassForm() {
    editingClass = null;
    $("className").value = "";
    $("classTeacher").value = "";

    $("classFormTitle").textContent = "Create a class";
    $("addClassBtn").textContent = "Create class";
    $("cancelClassBtn").classList.add("hidden");
}

function deleteClass(index) {
    if (!confirm("Delete this class? Its students stay but are removed from it.")) return;
    const id = data.classes[index].id;
    data.classes.splice(index, 1);
    data.students.forEach(function (s) {
        s.classIds = s.classIds.filter(classId => classId !== id);
    });
    saveData();
    resetClassForm();
    refresh();
}


// ---------- MARK ATTENDANCE ----------

// load the saved status for the chosen class and date
function loadMarks() {
    marks = {};
    const classId = $("markClass").value;
    const date = $("markDate").value;

    if (classId && date) {
        data.students.filter(s => s.classIds.includes(classId)).forEach(function (s) {
            const saved = data.records.find(r => r.sid === s.id && r.date === date && r.classId === classId);
            marks[s.id] = {
                status: saved ? saved.status : "present",
                note: saved ? saved.note : ""
            };
        });
    }
    renderMarks();
}

function renderMarks() {
    const classId = $("markClass").value;
    const search = $("markSearch").value.trim().toLowerCase();
    let rows = "";
    let number = 0;

    data.students.forEach(function (s, index) {
        if (!s.classIds.includes(classId) || !marks[s.id]) return;
        if (search && !(s.name + " " + s.id).toLowerCase().includes(search)) return;
        number++;

        let buttons = "";
        STATUSES.forEach(function (status) {
            const active = marks[s.id].status === status ? "active" : "";
            buttons += `<button type="button" class="status-btn ${status} ${active}"
                            data-action="set-status" data-index="${index}" data-status="${status}">${capital(status)}</button>`;
        });

        rows += `<tr>
                    <td>${number}</td>
                    <td><b>${esc(s.name)}</b><br><small>${esc(s.id)}</small></td>
                    <td><div class="status-buttons">${buttons}</div></td>
                    <td><input type="text" class="note" data-index="${index}" value="${esc(marks[s.id].note)}" placeholder="Optional note"></td>
                 </tr>`;
    });

    $("markBody").innerHTML = rows;
    showEmpty("markEmpty", number > 0);
    $("markEmpty").textContent = classId ? "No students to mark" : "Select a class first";
    updateCounters();
}

function updateCounters() {
    const c = countStatus(Object.values(marks));
    $("cPresent").textContent = c.present;
    $("cAbsent").textContent = c.absent;
    $("cLate").textContent = c.late;
    $("cExcused").textContent = c.excused;
}

function markAllPresent() {
    Object.values(marks).forEach(m => m.status = "present");
    renderMarks();
}

function saveAttendance() {
    const date = $("markDate").value;
    const classId = $("markClass").value;
    const ids = Object.keys(marks);

    if (!classId || !date) { toast("Pick a class and a date"); return; }
    if (ids.length === 0) { toast("No students to save"); return; }

    // remove old records for these students on this date, then add the new ones
    data.records = data.records.filter(r => !(r.date === date && r.classId === classId && marks[r.sid]));
    ids.forEach(function (id) {
        data.records.push({ date: date, sid: id, classId: classId, status: marks[id].status, note: marks[id].note || "" });
    });

    saveData();
    refresh();
    toast("Attendance saved");
}


// ---------- RECORDS ----------

function renderRecords() {
    fillSelect("recClass", classOptions("All classes"));
    fillSelect("historyStudent", studentOptions("Select student"));

    const classId = $("recClass").value;
    const from = $("recFrom").value;
    const to = $("recTo").value;
    const status = $("recStatus").value;

    // filter the records
    const list = data.records.filter(function (r) {
        if (classId && r.classId !== classId) return false;
        if (from && r.date < from) return false;
        if (to && r.date > to) return false;
        if (status && r.status !== status) return false;
        return true;
    });
    list.sort((a, b) => b.date.localeCompare(a.date));

    const c = countStatus(list);
    $("recTotal").textContent = list.length;
    $("recPresent").textContent = c.present;
    $("recAbsent").textContent = c.absent;
    $("recLate").textContent = c.late;
    $("recExcused").textContent = c.excused;

    let rows = "";
    list.forEach(function (r) {
        const s = findStudent(r.sid) || { name: "(deleted)" };
        rows += `<tr>
                    <td>${esc(r.date)}</td>
                    <td>${esc(r.sid)}</td>
                    <td>${esc(s.name)}</td>
                    <td>${esc(classNameOf(r.classId))}</td>
                    <td>${statusPill(r.status)}</td>
                    <td>${esc(r.note)}</td>
                 </tr>`;
    });
    $("recBody").innerHTML = rows;
    showEmpty("recEmpty", list.length > 0);

    // one student's history
    const studentId = $("historyStudent").value;
    const history = studentId ? recordsOf(studentId).sort((a, b) => b.date.localeCompare(a.date)) : [];

    let historyRows = "";
    history.forEach(function (r) {
        historyRows += `<tr>
                            <td>${esc(r.date)}</td>
                            <td>${esc(classNameOf(r.classId))}</td>
                            <td>${statusPill(r.status)}</td>
                            <td>${esc(r.note)}</td>
                        </tr>`;
    });
    $("historyBody").innerHTML = historyRows;
    showEmpty("historyEmpty", history.length > 0);
    $("historyEmpty").textContent = studentId ? "No records for this student" : "No student selected";
}


// ---------- REPORTS ----------

function setReportType(type) {
    reportType = type;

    document.querySelectorAll("#reportTypes .btn").forEach(function (button) {
        button.classList.toggle("on", button.dataset.type === type);
    });

    $("repDateBox").classList.toggle("hidden", type === "class" || type === "student");
    $("repClassBox").classList.toggle("hidden", type !== "class");
    $("repStudentBox").classList.toggle("hidden", type !== "student");

    if (type === "daily") $("repDateLabel").textContent = "Date";
    else if (type === "monthly") $("repDateLabel").textContent = "Any date in the month";
    else $("repDateLabel").textContent = "Any date in the week";

    makeReport();
}

function makeReport() {
    const date = $("repDate").value || today();
    let from = "";
    let to = "";
    let students = data.students;
    let classFilter = "";
    let range = "All recorded days";

    if (reportType === "daily") {
        from = to = date;
        range = date;
    } else if (reportType === "weekly") {
        const monday = getMonday(date);
        from = formatDate(monday);
        to = formatDate(addDays(monday, 6));
        range = from + " to " + to;
    } else if (reportType === "monthly") {
        const d = toDate(date);
        from = formatDate(new Date(d.getFullYear(), d.getMonth(), 1));
        to = formatDate(new Date(d.getFullYear(), d.getMonth() + 1, 0));
        range = from + " to " + to;
    } else if (reportType === "class") {
        const classId = $("repClass").value;
        students = students.filter(s => s.classIds.includes(classId));
        classFilter = classId;
        range = classId ? "Class: " + classNameOf(classId) : "Select a class";
    } else {
        const studentId = $("repStudent").value;
        students = students.filter(s => s.id === studentId);
        range = studentId ? "Student: " + findStudent(studentId).name : "Select a student";
    }

    reportRows = students.map(function (s) {
        const list = recordsOf(s.id).filter(r => (!from || r.date >= from) && (!to || r.date <= to) && (!classFilter || r.classId === classFilter));
        const c = countStatus(list);
        return [s.id, s.name, classNamesOf(s), c.present, c.absent, c.late, c.excused, percentText(percent(list))];
    });

    const names = { daily: "Daily", weekly: "Weekly", monthly: "Monthly", class: "Class", student: "Individual student" };
    $("repTitle").textContent = names[reportType] + " attendance report";
    $("repRange").textContent = range;

    let rows = "";
    reportRows.forEach(function (row) {
        rows += "<tr>" + row.map(value => `<td>${esc(value)}</td>`).join("") + "</tr>";
    });
    $("repBody").innerHTML = rows;
    showEmpty("repEmpty", reportRows.length > 0);

    if (reportType === "class") $("repEmpty").textContent = "Choose a class and click Generate report";
    else if (reportType === "student") $("repEmpty").textContent = "Choose a student and click Generate report";
    else $("repEmpty").textContent = "No students yet";
}

function exportCsv() {
    if (reportRows.length === 0) { toast("Generate a report first"); return; }

    const header = ["ID", "Name", "Class", "Present", "Absent", "Late", "Excused", "Rate"];
    const lines = [header].concat(reportRows).map(function (row) {
        return row.map(value => '"' + String(value).replace(/"/g, '""') + '"').join(",");
    });
    downloadFile("attendance-" + reportType + ".csv", lines.join("\n"), "text/csv");
}


// ---------- BACKUP AND RESTORE ----------

function downloadFile(name, text, type) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: type }));
    link.download = name;
    link.click();
}

function exportData() {
    const backup = { classes: data.classes, students: data.students, records: data.records };
    downloadFile(backupFileName(), JSON.stringify(backup, null, 2), "application/json");
    toast("Backup downloaded");
}

function backupFileName() {
    return "attendance-backup-" + today() + ".json";
}

function importData() {
    const file = $("backupFile").files[0];
    if (!file) { toast("Choose a backup file first"); return; }

    const reader = new FileReader();
    reader.onload = function () {
        try {
            const backup = JSON.parse(reader.result);
            if (!Array.isArray(backup.classes) || !Array.isArray(backup.students) || !Array.isArray(backup.records)) {
                throw new Error("bad file");
            }
            if (confirm("Replace all current data with this backup?")) {
                data.classes = backup.classes;
                data.students = backup.students;
                data.records = backup.records;
                fixData(data);
                saveData();
                refresh();
                toast("Backup restored");
            }
        } catch (error) {
            toast("That file is not a valid Roll Call backup");
        }
        $("backupFile").value = "";
    };
    reader.readAsText(file);
}


// ---------- SETTINGS ----------

function loadSettings() {
    $("setName").value = data.user.name || "";
    $("setUser").value = data.user.username;
    $("setEmail").value = data.user.email || "";
    $("darkMode").checked = data.dark;
}

function saveAccount() {
    const username = $("setUser").value.trim();
    if (!username) { toast("Username cannot be empty"); return; }

    data.user.name = $("setName").value.trim();
    data.user.username = username;
    data.user.email = $("setEmail").value.trim();
    saveData();
    showSidebarUser();
    toast("Account saved");
}

function changePassword() {
    const oldPass = $("pwOld").value;
    const newPass = $("pwNew").value;
    const confirmPass = $("pwConfirm").value;

    if (oldPass !== data.user.password) { toast("Current password is wrong"); return; }
    if (newPass.length < 6) { toast("New password must be at least 6 characters"); return; }
    if (newPass !== confirmPass) { toast("Passwords do not match"); return; }

    data.user.password = newPass;
    saveData();
    $("pwOld").value = "";
    $("pwNew").value = "";
    $("pwConfirm").value = "";
    toast("Password updated");
}

function applyDark() {
    document.documentElement.classList.toggle("dark", data.dark);
}

function toggleDark() {
    data.dark = $("darkMode").checked;
    saveData();
    applyDark();
}


// ---------- BUTTONS AND EVENTS ----------
// All clicks and changes are connected here, so the HTML has no onclick.

// login
$("loginBtn").addEventListener("click", login);
$("loginUser").addEventListener("keydown", function (e) { if (e.key === "Enter") login(); });
$("loginPass").addEventListener("keydown", function (e) { if (e.key === "Enter") login(); });
$("showBtn").addEventListener("click", toggleShowPassword);
$("logoutBtn").addEventListener("click", function (e) { e.preventDefault(); logout(); });

// students and classes
$("addStudentBtn").addEventListener("click", saveStudent);
$("cancelStudentBtn").addEventListener("click", resetStudentForm);
$("stuClasses").addEventListener("change", updateClassText);
$("stuSearch").addEventListener("input", renderStudents);
$("addClassBtn").addEventListener("click", saveClass);
$("cancelClassBtn").addEventListener("click", resetClassForm);

// mark attendance
$("markClass").addEventListener("change", loadMarks);
$("markDate").addEventListener("change", loadMarks);
$("markSearch").addEventListener("input", renderMarks);
$("markAllBtn").addEventListener("click", markAllPresent);
$("saveAttBtn").addEventListener("click", saveAttendance);

// typing a note for a student
$("markBody").addEventListener("input", function (e) {
    if (!e.target.classList.contains("note")) return;
    const student = data.students[e.target.dataset.index];
    marks[student.id].note = e.target.value;
});

// records filters
["recClass", "recFrom", "recTo", "recStatus", "historyStudent"].forEach(function (id) {
    $(id).addEventListener("change", renderRecords);
});

// reports
$("reportTypes").addEventListener("click", function (e) {
    if (e.target.dataset.type) setReportType(e.target.dataset.type);
});
$("makeReportBtn").addEventListener("click", makeReport);
$("csvBtn").addEventListener("click", exportCsv);
$("printBtn").addEventListener("click", function () { window.print(); });

// backup and settings
$("exportBtn").addEventListener("click", exportData);
$("importBtn").addEventListener("click", importData);
$("saveAccountBtn").addEventListener("click", saveAccount);
$("changePwBtn").addEventListener("click", changePassword);
$("darkMode").addEventListener("change", toggleDark);

// buttons made by JavaScript inside tables, and the menu links
document.addEventListener("click", function (e) {

    // close the classes dropdown when clicking anywhere else
    if (!e.target.closest("#stuDropdown")) $("stuDropdown").open = false;

    // menu links and any button with data-page
    const pageButton = e.target.closest("[data-page]");
    if (pageButton) {
        e.preventDefault();
        showPage(pageButton.dataset.page);
        return;
    }

    // table buttons
    const button = e.target.closest("[data-action]");
    if (!button) return;

    const action = button.dataset.action;
    const index = Number(button.dataset.index);

    if (action === "register") openRegister(index);
    if (action === "edit-student") editStudent(index);
    if (action === "delete-student") deleteStudent(index);
    if (action === "edit-class") editClass(index);
    if (action === "delete-class") deleteClass(index);

    if (action === "set-status") {
        marks[data.students[index].id].status = button.dataset.status;
        renderMarks();
    }
});


// ---------- START THE APP ----------

applyDark();
loadSettings();
$("markDate").value = today();
$("repDate").value = today();
$("fileName").textContent = "File name: " + backupFileName();

// stay logged in if the session was saved
if (localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY)) {
    enterApp();
}
