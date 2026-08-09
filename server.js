const express = require('express');
const bodyParser = require('body-parser');
const Datastore = require('nedb');
const app = express();

app.use(bodyParser.json());
app.use(express.static('public'));

// ডাটাবেজ ফাইল তৈরি
const db = {
    employees: new Datastore({ filename: 'employees.db', autoload: true }),
    attendance: new Datastore({ filename: 'attendance.db', autoload: true }),
    settings: new Datastore({ filename: 'settings.db', autoload: true }),
    admins: new Datastore({ filename: 'admins.db', autoload: true }) // নতুন অ্যাডমিন ডাটাবেজ
};

// অ্যাডমিন রেজিস্ট্রেশন
app.post('/api/admin/register-user', (req, res) => {
    const { username, password, role } = req.body;
    db.admins.findOne({ username }, (err, existing) => {
        if (existing) return res.status(400).json({ error: 'Username already exists' });
        db.admins.insert({ username, password, role }, (err, doc) => {
            res.json({ success: true });
        });
    });
});

// অ্যাডমিন লগইন
app.post('/api/admin/login-user', (req, res) => {
    const { username, password } = req.body;
    db.admins.findOne({ username, password }, (err, admin) => {
        if (!admin) return res.status(401).json({ error: 'Invalid credentials' });
        res.json({ username: admin.username, role: admin.role });
    });
});

// এমপ্লয়ী ও অন্যান্য রুটগুলো আগের মতোই থাকবে (নিচে সংক্ষেপে দেওয়া হলো)
app.get('/api/employees', (req, res) => {
    db.employees.find({}, (err, docs) => res.json(docs));
});

app.post('/api/employees/register', (req, res) => {
    db.employees.insert(req.body, (err, doc) => res.json({ success: true }));
});

// সেটিং রুট
app.get('/api/settings', (req, res) => {
    db.settings.findOne({ id: 'config' }, (err, doc) => res.json(doc || {}));
});

app.post('/api/settings', (req, res) => {
    db.settings.update({ id: 'config' }, req.body, { upsert: true }, () => res.json({ success: true }));
});

// অন্যান্য রুট (payroll, attendance) আগের মতোই রাখুন...
// মনে রাখবেন, সার্ভার রিস্টার্ট হলেও এখন থেকে admin.db ফাইলটি অ্যাডমিনদের তথ্য ধরে রাখবে।

app.listen(3000, () => console.log('Server running on port 3000'));
