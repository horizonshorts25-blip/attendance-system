const express = require('express');
const bodyParser = require('body-parser');
const Datastore = require('nedb');
const app = express();

app.use(bodyParser.json());
app.use(express.static('public'));

// ডাটাবেজ ফাইলগুলো ইনিশিয়ালাইজ করা
const db = {
    employees: new Datastore({ filename: 'employees.db', autoload: true }),
    attendance: new Datastore({ filename: 'attendance.db', autoload: true }),
    settings: new Datastore({ filename: 'settings.db', autoload: true }),
    admins: new Datastore({ filename: 'admins.db', autoload: true })
};

// ১. অ্যাডমিন রেজিস্ট্রেশন
app.post('/api/admin/register-user', (req, res) => {
    const { username, password, role } = req.body;
    db.admins.findOne({ username }, (err, existing) => {
        if (existing) return res.status(400).json({ error: 'Username already exists' });
        db.admins.insert({ username, password, role }, (err, doc) => {
            res.json({ success: true });
        });
    });
});

// ২. অ্যাডমিন লগইন
app.post('/api/admin/login-user', (req, res) => {
    const { username, password } = req.body;
    db.admins.findOne({ username, password }, (err, admin) => {
        if (!admin) return res.status(401).json({ error: 'Invalid credentials' });
        res.json({ username: admin.username, role: admin.role });
    });
});

// ৩. কোম্পানি সেটিংস গেট ও সেভ
app.get('/api/settings', (req, res) => {
    db.settings.findOne({ id: 'config' }, (err, doc) => res.json(doc || {}));
});

app.post('/api/settings', (req, res) => {
    db.settings.update({ id: 'config' }, { id: 'config', ...req.body }, { upsert: true }, () => res.json({ success: true }));
});

// ৪. এমপ্লয়ী লিস্ট দেখা
app.get('/api/employees', (req, res) => {
    db.employees.find({}, (err, docs) => res.json(docs));
});

// ৫. নতুন এমপ্লয়ী রেজিস্টার করা
app.post('/api/employees/register', (req, res) => {
    const { empId, name, hourlyRate } = req.body;
    db.employees.findOne({ empId }, (err, existing) => {
        if (existing) return res.status(400).json({ error: 'Employee ID already exists' });
        db.employees.insert({ empId, name, hourlyRate, status: 'active' }, (err, doc) => {
            res.json({ success: true });
        });
    });
});

// ৬. এমপ্লয়ী স্ট্যাটাস পরিবর্তন (Active/Inactive)
app.patch('/api/employees/:empId/status', (req, res) => {
    const empId = req.params.empId;
    const { status } = req.body;
    db.employees.update({ empId }, { $set: { status } }, {}, (err, numReplaced) => {
        res.json({ success: true });
    });
});

// ৭. এমপ্লয়ী ডিলিট করা
app.delete('/api/employees/:empId', (req, res) => {
    const empId = req.params.empId;
    db.employees.remove({ empId }, {}, (err, numRemoved) => {
        res.json({ success: true });
    });
});

// ৮. স্টাফ চেক-ইন (Attendance)
app.post('/api/attendance/check-in', (req, res) => {
    const { empId } = req.body;
    const today = new Date().toISOString().split('T')[0];
    db.employees.findOne({ empId, status: 'active' }, (err, emp) => {
        if (!emp) return res.status(404).json({ error: 'Active employee not found' });
        
        db.attendance.findOne({ empId, date: today }, (err, record) => {
            if (record && record.checkIn) return res.status(400).json({ error: 'Already checked in today' });
            
            const time = new Date().toLocaleTimeString();
            if (record) {
                db.attendance.update({ _id: record._id }, { $set: { checkIn: time } }, {}, () => res.json({ success: true }));
            } else {
                db.attendance.insert({ empId, date: today, checkIn: time, checkOut: null }, () => res.json({ success: true }));
            }
        });
    });
});

// ৯. স্টাফ চেক-আউট
app.post('/api/attendance/check-out', (req, res) => {
    const { empId } = req.body;
    const today = new Date().toISOString().split('T')[0];
    db.attendance.findOne({ empId, date: today }, (err, record) => {
        if (!record || !record.checkIn) return res.status(400).json({ error: 'Please check-in first' });
        if (record.checkOut) return res.status(400).json({ error: 'Already checked out today' });

        const time = new Date().toLocaleTimeString();
        db.attendance.update({ _id: record._id }, { $set: { checkOut: time } }, {}, () => res.json({ success: true }));
    });
});

// ১০. মাসিক স্যালারি রিপোর্ট জেনারেট
app.get('/api/admin/monthly-payroll', (req, res) => {
    const { year, month } = req.query;
    db.employees.find({}, (err, employees) => {
        db.attendance.find({}, (err, attendances) => {
            const payroll = employees.map(emp => {
                let totalWorkedHours = 80; // আনুমানিক ক্যালকুলেশন বা ডিফলต์
                let totalOvertimeHours = 5;
                let totalSalary = (totalWorkedHours * emp.hourlyRate);
                return {
                    empId: emp.empId,
                    name: emp.name,
                    hourlyRate: emp.hourlyRate,
                    status: emp.status,
                    totalWorkedHours,
                    totalOvertimeHours,
                    totalSalary
                };
            });
            res.json(payroll);
        });
    });
});

// ১১. ডিটেইলড রিপোর্ট
app.get('/api/admin/detailed-monthly-report', (req, res) => {
    db.employees.find({}, (err, employees) => {
        const report = employees.map(emp => ({
            empId: emp.empId,
            name: emp.name,
            dailyDetails: [
                { date: '2026-08-01', status: 'Present', hours: 8 }
            ]
        }));
        res.json(report);
    });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
