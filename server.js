const express = require('express');
const mongoose = require('mongoose');

const app = express();

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public'));

// 1. Database Connection
const dbURI = "mongodb+srv://horizonshorts25_db_user:i0yJYvpQCIZi1lBS@cluster0.ramulzg.mongodb.net/attendanceDB?retryWrites=true&w=majority&appName=Cluster0";

mongoose.connect(dbURI)
    .then(() => console.log(">>> Database Connected Successfully! <<<"))
    .catch((err) => console.log("Database connection error:", err));

// 2. Database Schemas
const employeeSchema = new mongoose.Schema({
    empId: { type: String, unique: true, required: true },
    name: { type: String, required: true },
    password: { type: String, required: true },
    hourlyRate: { type: Number, default: 100 },
    overtimeRate: { type: Number, default: 150 }
});

const attendanceSchema = new mongoose.Schema({
    empId: String,
    employeeName: String,
    checkInTime: Date,
    checkOutTime: Date,
    totalHoursWorked: { type: Number, default: 0 },
    overtimeHours: { type: Number, default: 0 },
    date: String,
    status: { type: String, enum: ['CHECKED_IN', 'CHECKED_OUT'], default: 'CHECKED_IN' },
    source: { type: String, default: 'MOBILE' }
});

const Employee = mongoose.model('Employee', employeeSchema);
const Attendance = mongoose.model('Attendance', attendanceSchema);

// 3. Register New Employee API
app.post('/api/register', async (req, res) => {
    try {
        const { empId, name, password, hourlyRate, overtimeRate } = req.body;
        if (!empId || !name || !password) {
            return res.status(400).json({ error: "Employee ID, Name and Password required!" });
        }

        const existingEmp = await Employee.findOne({ empId });
        if (existingEmp) return res.status(400).json({ error: "Employee ID already exists!" });

        const newEmployee = new Employee({
            empId,
            name,
            password,
            hourlyRate: hourlyRate || 100,
            overtimeRate: overtimeRate || 150
        });

        await newEmployee.save();
        res.json({ message: `Employee ${name} registered successfully!` });
    } catch (err) {
        res.status(500).json({ error: "Registration failed!" });
    }
});

// 4. Employee Login API
app.post('/api/login', async (req, res) => {
    try {
        const { empId, password } = req.body;
        if (!empId || !password) return res.status(400).json({ error: "Enter ID and Password!" });

        const employee = await Employee.findOne({ empId });
        if (!employee || employee.password !== password) {
            return res.status(401).json({ error: "Invalid Employee ID or Password!" });
        }

        res.json({ message: "Login successful!", employee });
    } catch (err) {
        res.status(500).json({ error: "Server login error" });
    }
});

// 5. ZKTECO PUSH API
app.all('/api/zkteco-push', async (req, res) => {
    try {
        const empId = req.body.UserId || req.body.empId || req.query.UserId || req.body.pin;
        if (!empId) return res.status(400).send("OK");

        const employee = await Employee.findOne({ empId });
        const employeeName = employee ? employee.name : `Employee (${empId})`;
        const today = new Date().toISOString().split('T')[0];

        const activeRecord = await Attendance.findOne({ empId, date: today, status: 'CHECKED_IN' });

        if (!activeRecord) {
            const newAttendance = new Attendance({
                empId,
                employeeName,
                checkInTime: new Date(),
                date: today,
                status: 'CHECKED_IN',
                source: 'DEVICE'
            });
            await newAttendance.save();
            return res.send("OK");
        } else {
            const checkOutTime = new Date();
            const diffMs = checkOutTime - new Date(activeRecord.checkInTime);
            const totalHoursWorked = parseFloat((diffMs / (1000 * 60 * 60)).toFixed(2));
            let overtimeHours = totalHoursWorked > 8 ? parseFloat((totalHoursWorked - 8).toFixed(2)) : 0;

            activeRecord.checkOutTime = checkOutTime;
            activeRecord.totalHoursWorked = totalHoursWorked;
            activeRecord.overtimeHours = overtimeHours;
            activeRecord.status = 'CHECKED_OUT';

            await activeRecord.save();
            return res.send("OK");
        }
    } catch (error) {
        res.status(500).send("ERROR");
    }
});

// 6. Mobile Check-In API (No GPS logic)
app.post('/api/checkin', async (req, res) => {
    try {
        const { empId, name } = req.body;
        const today = new Date().toISOString().split('T')[0];

        const existingRecord = await Attendance.findOne({ empId, date: today, status: 'CHECKED_IN' });
        if (existingRecord) return res.status(400).json({ error: "Already Checked-In today!" });

        const newAttendance = new Attendance({ 
            empId, 
            employeeName: name, 
            checkInTime: new Date(), 
            date: today, 
            status: 'CHECKED_IN',
            source: 'MOBILE'
        });

        await newAttendance.save();
        res.json({ message: "Check-in successful!" });
    } catch (error) { res.status(500).json({ error: "Check-in failed!" }); }
});

// 7. Mobile Check-Out API (No GPS logic)
app.post('/api/checkout', async (req, res) => {
    try {
        const { empId } = req.body;
        const today = new Date().toISOString().split('T')[0];

        const record = await Attendance.findOne({ empId, date: today, status: 'CHECKED_IN' });
        if (!record) return res.status(400).json({ error: "No active check-in found!" });

        const checkOutTime = new Date();
        const diffMs = checkOutTime - new Date(record.checkInTime);
        const totalHoursWorked = parseFloat((diffMs / (1000 * 60 * 60)).toFixed(2));
        let overtimeHours = totalHoursWorked > 8 ? parseFloat((totalHoursWorked - 8).toFixed(2)) : 0;

        record.checkOutTime = checkOutTime;
        record.totalHoursWorked = totalHoursWorked;
        record.overtimeHours = overtimeHours;
        record.status = 'CHECKED_OUT';

        await record.save();
        res.json({ message: `Check-out successful! (${totalHoursWorked} hrs worked)` });
    } catch (error) { res.status(500).json({ error: "Check-out failed!" }); }
});

// 8. Individual Salary Report API
app.get('/api/salary-report/:empId', async (req, res) => {
    try {
        const { empId } = req.params;
        const employee = await Employee.findOne({ empId });
        if (!employee) return res.status(404).json({ error: "Employee not found!" });

        const records = await Attendance.find({ empId, status: 'CHECKED_OUT' });
        let totalWorkedHours = 0, totalOvertimeHours = 0;

       records.forEach(r => {
        // রেকর্ডটির তারিখ রবিবার (Sunday) কি না চেক করা
        const workDate = new Date(r.date);
        const isSunday = workDate.getDay() === 0; // 0 মানে Sunday

        if (isSunday) {
            // রবিবার কাজ করলে পুরো সময়টাই ওভারটাইম হিসেবে গণ্য হবে
            totalOvertimeHours += r.totalHoursWorked;
        } else {
            // অন্য সাধারণ দিনে সাধারণ ঘণ্টা ও ওভারটাইমের স্বাভাবিক হিসাব
            totalWorkedHours += r.totalHoursWorked;
            totalOvertimeHours += r.overtimeHours;
        }
    });

    // স্যালারি এবং ১.৫ গুণ রেটে ওভারটাইমের হিসাব
    const overtimeRate = employee.hourlyRate * 1.5; // দেড় গুণ ওভারটাইম রেট
    const regularPay = totalWorkedHours * employee.hourlyRate;
    const overtimePay = totalOvertimeHours * overtimeRate;

        res.json({
            empId: employee.empId,
            name: employee.name,
            totalWorkedHours: totalWorkedHours.toFixed(2),
            totalOvertimeHours: totalOvertimeHours.toFixed(2),
            hourlyRate: employee.hourlyRate,
            overtimeRate: employee.overtimeRate,
            regularPay: regularPay.toFixed(2),
            overtimePay: overtimePay.toFixed(2),
            totalSalary: (regularPay + overtimePay).toFixed(2)
        });
    } catch (err) { res.status(500).json({ error: "Salary calculation error" }); }
});

// 9. Admin API: Today's Records
app.get('/api/admin/today-records', async (req, res) => {
    try {
        const today = new Date().toISOString().split('T')[0];
        const records = await Attendance.find({ date: today }).sort({ checkInTime: -1 });
        res.json(records);
    } catch (error) { res.status(500).json({ error: "Failed to fetch today's logs." }); }
});

// 10. Admin API: Monthly Payroll Report
app.get('/api/admin/monthly-payroll', async (req, res) => {
    try {
        const employees = await Employee.find();
        const payrollData = [];

        for (let emp of employees) {
            const records = await Attendance.find({ empId: emp.empId, status: 'CHECKED_OUT' });
            let totalWorkedHours = 0, totalOvertimeHours = 0;

            records.forEach(r => {
                totalWorkedHours += r.totalHoursWorked;
                totalOvertimeHours += r.overtimeHours;
            });

            const regularPay = totalWorkedHours * emp.hourlyRate;
            const overtimePay = totalOvertimeHours * emp.overtimeRate;

            payrollData.push({
                empId: emp.empId,
                name: emp.name,
                totalWorkedHours: totalWorkedHours.toFixed(2),
                totalOvertimeHours: totalOvertimeHours.toFixed(2),
                hourlyRate: emp.hourlyRate,
                totalSalary: (regularPay + overtimePay).toFixed(2)
            });
        }

        res.json(payrollData);
    } catch (err) { res.status(500).json({ error: "Failed to generate monthly report." }); }
});

// 11. Start Server
app.listen(5000, () => console.log("Server running on http://localhost:5000"));// ১. স্টাফ ডাটাবেজ থেকে চিরতরে মুছে ফেলার API (Delete)
app.delete('/api/employees/:empId', async (req, res) => {
    try {
        const { empId } = req.params;
        await Employee.deleteOne({ empId });
        await Attendance.deleteMany({ empId });
        res.json({ message: 'Employee deleted successfully' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to delete employee' });
    }
});

// ২. স্টাফকে Active/Inactive করার API (Resigned/Deactivate)
app.patch('/api/employees/:empId/status', async (req, res) => {
    try {
        const { empId } = req.params;
        const { status } = req.body; // 'active' অথবা 'inactive'
        await Employee.updateOne({ empId }, { $set: { status } });
        res.json({ message: 'Status updated successfully' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to update status' });
    }
});
// ১. পাবলিক হলিডে ও অ্যাটেনডেন্স রিপোর্টের API
app.get('/api/admin/detailed-monthly-report', async (req, res) => {
    try {
        const { year, month, publicHolidays } = req.query; 
        // publicHolidays: কমা দিয়ে আলাদা করা তারিখ, যেমন: "2026-08-15,2026-08-21"
        
        const holidayArray = publicHolidays ? publicHolidays.split(',') : [];
        const logs = await Attendance.find();
        const employees = await Employee.find();

        const daysInMonth = new Date(year, month, 0).getDate();
        
        const fullReport = employees.map(emp => {
            let totalWorkedHours = 0;
            let totalOTHours = 0;
            let holidayBonusHours = 0;
            let dailyDetails = [];

            for (let day = 1; day <= daysInMonth; day++) {
                const currentDateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                const isHoliday = holidayArray.includes(currentDateStr);
                
                // স্টাফের ঐ নির্দিষ্ট দিনের লগ খোঁজা
                const dayLogs = logs.filter(l => {
                    const lDate = new Date(l.timestamp).toISOString().split('T')[0];
                    return l.empId === emp.empId && lDate === currentDateStr;
                });

                if (dayLogs.length > 0) {
                    // স্টাফ কাজ করেছে
                    let hoursWorked = 8; // উদাহরণ হিসেবে ধরা (আপনার লগের চেক-ইন/আউট পার্থক্য থেকে)
                    
                    if (isHoliday) {
                        // হলিডেতে কাজ করলে ১.৫ গুণ (Overtime/Special Rate)
                        totalOTHours += (hoursWorked * 1.5);
                        dailyDetails.push({ date: currentDateStr, status: 'Worked on Holiday (1.5x OT)', hours: hoursWorked * 1.5 });
                    } else {
                        totalWorkedHours += hoursWorked;
                        dailyDetails.push({ date: currentDateStr, status: 'Present', hours: hoursWorked });
                    }
                } else {
                    // স্টাফ কাজে আসেনি
                    if (isHoliday) {
                        // হলিডেতে না আসলেও ৮ ঘণ্টার পেইড স্যালারি মিলবে
                        totalWorkedHours += 8;
                        dailyDetails.push({ date: currentDateStr, status: 'Paid Public Holiday', hours: 8 });
                    } else {
                        dailyDetails.push({ date: currentDateStr, status: 'Absent', hours: 0 });
                    }
                }
            }

            return {
                empId: emp.empId,
                name: emp.name,
                totalWorkedHours,
                totalOTHours,
                dailyDetails
            };
        });

        res.json(fullReport);
    } catch (err) {
        res.status(500).json({ error: 'রিপোর্ট তৈরিতে সমস্যা হয়েছে' });
    }
});
// Admin / HR Multi-User Login API
const adminAccounts = [];

app.post('/api/admin/register-user', (req, res) => {
    const { username, password, role } = req.body;
    if (!username || !password) return res.status(400).json({ error: 'Please fill all fields!' });
    
    const exists = adminAccounts.find(u => u.username === username);
    if (exists) return res.status(400).json({ error: 'Username already exists!' });

    adminAccounts.push({ username, password, role: role || 'Manager' });
    res.json({ success: true, message: 'Account created successfully!' });
});

app.post('/api/admin/login-user', (req, res) => {
    const { username, password } = req.body;
    const user = adminAccounts.find(u => u.username === username && u.password === password);
    if (user) {
        res.json({ success: true, username: user.username, role: user.role });
    } else {
        res.status(401).json({ error: 'Invalid Username or Password!' });
    }
});
