const bcrypt = require('bcryptjs');
const hash = '$2b$12$BnCKuhSbuAS8NFL3Hb7rROOqrAhq59obsvP62LQ8zYkRo7e.uj1mW';
console.log('password123:', bcrypt.compareSync('password123', hash));
console.log('student123:', bcrypt.compareSync('student123', hash));
console.log('123456:', bcrypt.compareSync('123456', hash));
console.log('password:', bcrypt.compareSync('password', hash));
console.log('Student@123:', bcrypt.compareSync('Student@123', hash));