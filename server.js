// ==========================================================
//   תקציבי אביב · server.js — גרסה 3 (הרצאה 14)
//   קטגוריות + /api/stats + דשבורד BI חי ב-/dashboard
// ==========================================================

// --- part 1: load the two toolkits (unchanged) ---
const express = require('express');
const { Pool } = require('pg');

const app = express();
app.use(express.json());

const BUDGET = 1650;

// --- part 2: connect to the database (unchanged) ---
if (!process.env.DATABASE_URL) {
  console.log('==========================================================');
  console.log('  שגיאה: לא הוגדר DATABASE_URL — אין כתובת למסד הנתונים');
  console.log('  הפתרון: הריצו בטרמינל את הפקודה הבאה, עם המחרוזת');
  console.log('  שהעתקתם מ-Neon בין הגרשיים, ואז הריצו שוב node server.js');
  console.log("  export DATABASE_URL='postgresql://.....'");
  console.log('==========================================================');
  process.exit(1);
}
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// --- part 3: create the table + make sure the category column exists ---
async function initDb() {
  await pool.query(
    'CREATE TABLE IF NOT EXISTS expenses (' +
    ' id SERIAL PRIMARY KEY,' +
    ' description TEXT NOT NULL,' +
    ' amount NUMERIC(10,2) NOT NULL,' +
    ' expense_date DATE NOT NULL DEFAULT CURRENT_DATE' +
    ')'
  );
  await pool.query(
    "ALTER TABLE expenses ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'אחר'"
  );
}

// --- part 4: the API endpoints (unchanged from version 2) ---

app.get('/api/summary', async (req, res) => {
  const r = await pool.query('SELECT COALESCE(SUM(amount), 0) AS spent FROM expenses');
  const spent = Number(r.rows[0].spent);
  res.json({ budget: BUDGET, spent: spent, balance: BUDGET - spent });
});

app.get('/api/expenses', async (req, res) => {
  const r = await pool.query('SELECT * FROM expenses ORDER BY id DESC');
  res.json(r.rows);
});

app.post('/api/expenses', async (req, res) => {
  const description = req.body.description;
  const amount = req.body.amount;
  const category = req.body.category || 'אחר';
  if (!description || !amount) {
    return res.status(400).json({ error: 'חסר תיאור או סכום' });
  }
  const r = await pool.query(
    'INSERT INTO expenses (description, amount, category) VALUES ($1, $2, $3) RETURNING *',
    [description, amount, category]
  );
  res.status(201).json(r.rows[0]);
});

app.delete('/api/expenses/:id', async (req, res) => {
  await pool.query('DELETE FROM expenses WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
});

app.get('/api/stats', async (req, res) => {
  const byCategory = await pool.query(
    'SELECT category, SUM(amount) AS total FROM expenses GROUP BY category ORDER BY total DESC'
  );
  const byDay = await pool.query(
    'SELECT expense_date, SUM(amount) AS total FROM expenses GROUP BY expense_date ORDER BY expense_date'
  );
  const top = await pool.query(
    'SELECT description, amount, category FROM expenses ORDER BY amount DESC LIMIT 5'
  );
  res.json({
    byCategory: byCategory.rows.map(function (r) {
      return { category: r.category, total: Number(r.total) };
    }),
    byDay: byDay.rows.map(function (r) {
      return { day: r.expense_date, total: Number(r.total) };
    }),
    top: top.rows.map(function (r) {
      return { description: r.description, amount: Number(r.amount), category: r.category };
    })
  });
});

// --- part 5a: the main page. NEW: a link to the dashboard ---
const PAGE = `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>תקציבי אביב</title>
<style>
  body{font-family:Arial,sans-serif;background:#faf7f0;color:#142a45;margin:0;padding:24px}
  .wrap{max-width:760px;margin:0 auto}
  h1{text-align:center;margin:8px 0 2px}
  .sub{text-align:center;color:#666;font-size:14px;margin-bottom:8px}
  .period{display:block;width:fit-content;margin:0 auto 10px;padding:4px 16px;border:1px solid #c39a3a;border-radius:999px;background:#f3e6c4;font-size:13px}
  .dashlink{display:block;text-align:center;margin-bottom:16px;font-weight:bold;color:#142a45}
  .cards{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px}
  .card{flex:1;min-width:150px;border-radius:12px;padding:14px;color:#fff}
  .c1{background:#142a45}.c2{background:#4a341c}.c3{background:#1c3f2f}
  .card .l{font-size:12px;color:#d8b862}
  .card .v{font-size:22px;font-weight:bold}
  .bar{height:10px;background:#ece3cf;border-radius:999px;overflow:hidden;margin-bottom:20px}
  .bar>div{height:100%;background:#c39a3a}
  form{display:flex;gap:8px;flex-wrap:wrap;background:#fff;border:1px solid #ece3cf;border-radius:12px;padding:12px;margin-bottom:16px}
  input,select{flex:1;min-width:130px;padding:10px;border:1px solid #ccc;border-radius:8px;font-size:15px;background:#fff}
  button{padding:10px 18px;border:none;border-radius:8px;background:#142a45;color:#fff;font-size:15px;cursor:pointer}
  table{width:100%;border-collapse:collapse;background:#fff;border-radius:12px;overflow:hidden}
  th{background:#142a45;color:#fff;padding:8px;font-size:13px;text-align:right}
  td{padding:8px;border-bottom:1px solid #ece3cf;font-size:14px}
  .del{background:#8b1e1e;padding:4px 10px;font-size:12px}
  .cat{background:#f3e6c4;border-radius:999px;padding:2px 10px;font-size:12px;white-space:nowrap}
  .empty{text-align:center;color:#999;padding:14px}
</style>
</head>
<body>
<div class="wrap">
  <h1>תקציבי אביב</h1>
  <div class="sub">מערכת ניהול תקציב אישית · הנתונים נשמרים ב-Postgres בענן</div>
  <span class="period">3.7.2026 – 30.9.2026</span>
  <a class="dashlink" href="/dashboard">📊 לדשבורד החדש ←</a>
  <div class="cards">
    <div class="card c1"><div class="l">היקף תקציב כולל</div><div class="v" id="budget">...</div></div>
    <div class="card c2"><div class="l">ניצול בפועל</div><div class="v" id="spent">...</div></div>
    <div class="card c3"><div class="l">יתרה זמינה</div><div class="v" id="balance">...</div></div>
  </div>
  <div class="bar"><div id="barFill" style="width:0%"></div></div>
  <form id="addForm">
    <input id="desc" placeholder="תיאור ההוצאה (למשל: רישיון תוכנה)" required>
    <input id="amount" type="number" step="0.01" min="0.01" placeholder="סכום בדולרים" required>
    <select id="category">
      <option>מזון</option>
      <option>תחבורה</option>
      <option>בילויים</option>
      <option>לימודים</option>
      <option>קניות</option>
      <option>אחר</option>
    </select>
    <button type="submit">רישום ההוצאה</button>
  </form>
  <table>
    <thead><tr><th>תאריך</th><th>קטגוריה</th><th>תיאור</th><th>סכום</th><th>מחיקה</th></tr></thead>
    <tbody id="rows"></tbody>
  </table>
</div>
<script>
function money(n){ return '$' + Number(n).toFixed(2); }
function esc(s){ var d = document.createElement('div'); d.textContent = s; return d.innerHTML; }
function load(){
  fetch('/api/summary').then(function(r){ return r.json(); }).then(function(s){
    document.getElementById('budget').textContent = money(s.budget);
    document.getElementById('spent').textContent = money(s.spent);
    document.getElementById('balance').textContent = money(s.balance);
    var pct = s.budget > 0 ? Math.min(100, Math.round(s.spent / s.budget * 100)) : 0;
    document.getElementById('barFill').style.width = pct + '%';
  });
  fetch('/api/expenses').then(function(r){ return r.json(); }).then(function(list){
    var tb = document.getElementById('rows');
    if (list.length === 0) {
      tb.innerHTML = '<tr><td colspan="5" class="empty">אין הוצאות עדיין — הוסיפו את הראשונה בטופס למעלה</td></tr>';
      return;
    }
    var html = '';
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      var d = new Date(e.expense_date).toLocaleDateString('he-IL');
      html += '<tr><td>' + d + '</td><td><span class="cat">' + esc(e.category) + '</span></td><td>' + esc(e.description) + '</td><td>' + money(e.amount) +
              '</td><td><button class="del" onclick="delExpense(' + e.id + ')">מחיקה</button></td></tr>';
    }
    tb.innerHTML = html;
  });
}
document.getElementById('addForm').addEventListener('submit', function(ev){
  ev.preventDefault();
  var body = JSON.stringify({
    description: document.getElementById('desc').value,
    amount: document.getElementById('amount').value,
    category: document.getElementById('category').value
  });
  fetch('/api/expenses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body })
    .then(function(){ document.getElementById('addForm').reset(); load(); });
});
function delExpense(id){
  fetch('/api/expenses/' + id, { method: 'DELETE' }).then(load);
}
load();
</script>
</body>
</html>`;

app.get('/', (req, res) => {
  res.send(PAGE);
});

// --- part 5b: NEW (lecture 14) — the dashboard page (the "manager's office") ---
const DASH = `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>תקציבי אביב · דשבורד</title>
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.9/dist/chart.umd.min.js"></script>
<style>
  body{font-family:Arial,sans-serif;background:#faf7f0;color:#142a45;margin:0;padding:24px}
  .wrap{max-width:900px;margin:0 auto}
  h1{text-align:center;margin:8px 0 2px}
  .sub{text-align:center;color:#666;font-size:14px;margin-bottom:18px}
  .sub a{color:#142a45;font-weight:bold}
  .cards{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px}
  .card{flex:1;min-width:150px;border-radius:12px;padding:14px;color:#fff}
  .c1{background:#142a45}.c2{background:#4a341c}.c3{background:#1c3f2f}
  .card .l{font-size:12px;color:#d8b862}
  .card .v{font-size:22px;font-weight:bold}
  .panels{display:flex;gap:14px;flex-wrap:wrap;margin-bottom:16px}
  .panel{flex:1;min-width:280px;background:#fff;border:1px solid #ece3cf;border-radius:12px;padding:14px}
  .panel h3{margin:0 0 10px;font-size:15px;text-align:center}
  table{width:100%;border-collapse:collapse;background:#fff;border-radius:12px;overflow:hidden;margin-bottom:16px}
  th{background:#142a45;color:#fff;padding:8px;font-size:13px;text-align:right}
  td{padding:8px;border-bottom:1px solid #ece3cf;font-size:14px}
  .refresh{display:block;margin:0 auto;padding:10px 22px;border:none;border-radius:8px;background:#142a45;color:#fff;font-size:15px;cursor:pointer}
</style>
</head>
<body>
<div class="wrap">
  <h1>📊 דשבורד תקציבי אביב</h1>
  <div class="sub">כל הגרפים מחושבים חיים מ-Postgres · <a href="/">← חזרה לאפליקציה</a></div>
  <div class="cards">
    <div class="card c1"><div class="l">היקף תקציב כולל</div><div class="v" id="budget">...</div></div>
    <div class="card c2"><div class="l">ניצול בפועל</div><div class="v" id="spent">...</div></div>
    <div class="card c3"><div class="l">יתרה זמינה</div><div class="v" id="balance">...</div></div>
  </div>
  <div class="panels">
    <div class="panel"><h3>🍩 על מה הולך הכסף? (לפי קטגוריה)</h3><canvas id="catChart"></canvas></div>
    <div class="panel"><h3>📊 כמה הוצאנו בכל יום?</h3><canvas id="dayChart"></canvas></div>
  </div>
  <table>
    <thead><tr><th>#</th><th>🏆 חמש ההוצאות הגדולות</th><th>קטגוריה</th><th>סכום</th></tr></thead>
    <tbody id="topRows"></tbody>
  </table>
  <button class="refresh" id="refreshBtn">🔄 רענון נתונים</button>
</div>
<script>
var charts = { cat: null, day: null };
var COLORS = ['#c39a3a','#142a45','#1c3f2f','#8b1e1e','#4a341c','#5b7a9d','#7a5c8a','#3d6b6b'];
function money(n){ return '$' + Number(n).toFixed(2); }
function esc(s){ var d = document.createElement('div'); d.textContent = s; return d.innerHTML; }
function load(){
  fetch('/api/summary').then(function(r){ return r.json(); }).then(function(s){
    document.getElementById('budget').textContent = money(s.budget);
    document.getElementById('spent').textContent = money(s.spent);
    document.getElementById('balance').textContent = money(s.balance);
  });
  fetch('/api/stats').then(function(r){ return r.json(); }).then(function(s){
    // --- the donut: parts of a whole, one slice per category ---
    if (charts.cat) charts.cat.destroy();
    charts.cat = new Chart(document.getElementById('catChart'), {
      type: 'doughnut',
      data: {
        labels: s.byCategory.map(function(x){ return x.category; }),
        datasets: [{
          data: s.byCategory.map(function(x){ return x.total; }),
          backgroundColor: COLORS
        }]
      },
      options: { plugins: { legend: { position: 'bottom', rtl: true } } }
    });
    // --- the bars: one column per day ---
    if (charts.day) charts.day.destroy();
    charts.day = new Chart(document.getElementById('dayChart'), {
      type: 'bar',
      data: {
        labels: s.byDay.map(function(x){ return new Date(x.day).toLocaleDateString('he-IL'); }),
        datasets: [{
          label: 'סך הוצאות ביום ($)',
          data: s.byDay.map(function(x){ return x.total; }),
          backgroundColor: '#c39a3a'
        }]
      },
      options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } }
    });
    // --- the top-five table ---
    var tb = document.getElementById('topRows');
    var html = '';
    for (var i = 0; i < s.top.length; i++) {
      var t = s.top[i];
      html += '<tr><td>' + (i + 1) + '</td><td>' + esc(t.description) + '</td><td>' +
              esc(t.category) + '</td><td>' + money(t.amount) + '</td></tr>';
    }
    tb.innerHTML = html;
  });
}
document.getElementById('refreshBtn').addEventListener('click', load);
load();
</script>
</body>
</html>`;

// NEW (lecture 14): the dashboard gets its own address
app.get('/dashboard', (req, res) => {
  res.send(DASH);
});

// --- part 6: start everything, in the right order (unchanged) ---
const PORT = process.env.PORT || 8080;

initDb()
  .then(() => {
    console.log('OK: מחובר ל-Postgres והטבלה מוכנה (כולל עמודת category)');
    app.listen(PORT, () => {
      console.log('OK: תקציבי אביב גרסה 3 (עם דשבורד) מאזינה על פורט ' + PORT);
    });
  })
  .catch((err) => {
    console.log('שגיאה: החיבור למסד הנתונים נכשל');
    console.log('הודעת המערכת: ' + err.message);
    console.log('בדקו: האם העתקתם את המחרוזת המלאה מ-Neon? האם היא בין גרשיים?');
    process.exit(1);
  });