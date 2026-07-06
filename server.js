// ==========================================================
//   תקציבי אביב · server.js — הגרסה המלאה והסופית
//   Express server + direct Postgres (Neon) + built-in page
// ==========================================================

// --- part 1: load the two toolkits we installed with npm ---
const express = require('express');   // npm install express
const { Pool } = require('pg');       // npm install pg

const app = express();
app.use(express.json());   // teach the server to read JSON sent by the browser

const BUDGET = 1650;        // the total budget, in dollars

// --- part 2: connect to the database (the "pantry") ---
// the address + password come from an environment variable — NEVER from the code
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

// --- part 3: create our table automatically, if it does not exist yet ---
async function initDb() {
  await pool.query(
    'CREATE TABLE IF NOT EXISTS expenses (' +
    ' id SERIAL PRIMARY KEY,' +
    ' description TEXT NOT NULL,' +
    ' amount NUMERIC(10,2) NOT NULL,' +
    ' expense_date DATE NOT NULL DEFAULT CURRENT_DATE' +
    ')'
  );
}

// --- part 4: the API endpoints (the "order notes" the kitchen understands) ---

// GET /api/summary → the budget, how much was spent, and the balance
app.get('/api/summary', async (req, res) => {
  const r = await pool.query('SELECT COALESCE(SUM(amount), 0) AS spent FROM expenses');
  const spent = Number(r.rows[0].spent);
  res.json({ budget: BUDGET, spent: spent, balance: BUDGET - spent });
});

// GET /api/expenses → the full list of expenses, newest first
app.get('/api/expenses', async (req, res) => {
  const r = await pool.query('SELECT * FROM expenses ORDER BY id DESC');
  res.json(r.rows);
});

// POST /api/expenses → add a new expense (sent from the form on the page)
app.post('/api/expenses', async (req, res) => {
  const description = req.body.description;
  const amount = req.body.amount;
  if (!description || !amount) {
    return res.status(400).json({ error: 'חסר תיאור או סכום' });
  }
  const r = await pool.query(
    'INSERT INTO expenses (description, amount) VALUES ($1, $2) RETURNING *',
    [description, amount]
  );
  res.status(201).json(r.rows[0]);
});

// DELETE /api/expenses/:id → delete one expense by its id number
app.delete('/api/expenses/:id', async (req, res) => {
  await pool.query('DELETE FROM expenses WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
});

// --- part 5: the page itself (the "dining room"), served at the home address ---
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
  .period{display:block;width:fit-content;margin:0 auto 18px;padding:4px 16px;border:1px solid #c39a3a;border-radius:999px;background:#f3e6c4;font-size:13px}
  .cards{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px}
  .card{flex:1;min-width:150px;border-radius:12px;padding:14px;color:#fff}
  .c1{background:#142a45}.c2{background:#4a341c}.c3{background:#1c3f2f}
  .card .l{font-size:12px;color:#d8b862}
  .card .v{font-size:22px;font-weight:bold}
  .bar{height:10px;background:#ece3cf;border-radius:999px;overflow:hidden;margin-bottom:20px}
  .bar>div{height:100%;background:#c39a3a}
  form{display:flex;gap:8px;flex-wrap:wrap;background:#fff;border:1px solid #ece3cf;border-radius:12px;padding:12px;margin-bottom:16px}
  input{flex:1;min-width:130px;padding:10px;border:1px solid #ccc;border-radius:8px;font-size:15px}
  button{padding:10px 18px;border:none;border-radius:8px;background:#142a45;color:#fff;font-size:15px;cursor:pointer}
  table{width:100%;border-collapse:collapse;background:#fff;border-radius:12px;overflow:hidden}
  th{background:#142a45;color:#fff;padding:8px;font-size:13px;text-align:right}
  td{padding:8px;border-bottom:1px solid #ece3cf;font-size:14px}
  .del{background:#8b1e1e;padding:4px 10px;font-size:12px}
  .empty{text-align:center;color:#999;padding:14px}
</style>
</head>
<body>
<div class="wrap">
  <h1>תקציבי אביב</h1>
  <div class="sub">מערכת ניהול תקציב אישית · הנתונים נשמרים ב-Postgres בענן</div>
  <span class="period">3.7.2026 – 30.9.2026</span>
  <div class="cards">
    <div class="card c1"><div class="l">היקף תקציב כולל</div><div class="v" id="budget">...</div></div>
    <div class="card c2"><div class="l">ניצול בפועל</div><div class="v" id="spent">...</div></div>
    <div class="card c3"><div class="l">יתרה זמינה</div><div class="v" id="balance">...</div></div>
  </div>
  <div class="bar"><div id="barFill" style="width:0%"></div></div>
  <form id="addForm">
    <input id="desc" placeholder="תיאור ההוצאה (למשל: רישיון תוכנה)" required>
    <input id="amount" type="number" step="0.01" min="0.01" placeholder="סכום בדולרים" required>
    <button type="submit">רישום ההוצאה</button>
  </form>
  <table>
    <thead><tr><th>תאריך</th><th>תיאור</th><th>סכום</th><th>מחיקה</th></tr></thead>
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
      tb.innerHTML = '<tr><td colspan="4" class="empty">אין הוצאות עדיין — הוסיפו את הראשונה בטופס למעלה</td></tr>';
      return;
    }
    var html = '';
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      var d = new Date(e.expense_date).toLocaleDateString('he-IL');
      html += '<tr><td>' + d + '</td><td>' + esc(e.description) + '</td><td>' + money(e.amount) +
              '</td><td><button class="del" onclick="delExpense(' + e.id + ')">מחיקה</button></td></tr>';
    }
    tb.innerHTML = html;
  });
}
document.getElementById('addForm').addEventListener('submit', function(ev){
  ev.preventDefault();
  var body = JSON.stringify({
    description: document.getElementById('desc').value,
    amount: document.getElementById('amount').value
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

// --- part 6: start everything, in the right order ---
// on Render, the platform chooses the door number and passes it in PORT;
// in Cloud Shell there is no PORT variable, so we fall back to 8080
const PORT = process.env.PORT || 8080;

initDb()
  .then(() => {
    console.log('OK: מחובר ל-Postgres והטבלה מוכנה');
    app.listen(PORT, () => {
      console.log('OK: תקציבי אביב פועלת ומאזינה על פורט ' + PORT);
    });
  })
  .catch((err) => {
    console.log('שגיאה: החיבור למסד הנתונים נכשל');
    console.log('הודעת המערכת: ' + err.message);
    console.log('בדקו: האם העתקתם את המחרוזת המלאה מ-Neon? האם היא בין גרשיים?');
    process.exit(1);
  });