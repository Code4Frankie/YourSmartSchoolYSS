const { mongoose, connectDB } = require('../config/database');
const School = require('./School');
const User = require('./User');
const Student = require('./Student');
const Class = require('./Class');
const Attendance = require('./Attendance');

module.exports = { mongoose, connectDB, School, User, Student, Class, Attendance };
