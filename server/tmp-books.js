// DO NOT COMMIT - delete after testing
const mongoose = require('mongoose');
const connectDB = require('./src/config/db');
const { Item, User, Reservation } = require('./src/models');
const day = (n) => new Date(new Date(Date.now() + n * 86400000).toISOString().slice(0, 10) + 'T00:00:00.000Z');
(async () => {
  await connectDB();
  const item = await Item.findOne({ title: /Bosch/ });
  const borrower = await User.findOne({ username: 'member1' });
  const query = { item: item._id, borrower: borrower._id, startDate: day(5), endDate: day(8) };
  if (process.argv[2] === 'undo') {
    console.log('removed', (await Reservation.deleteMany(query)).deletedCount);
  } else {
    await Reservation.create({ ...query, lender: item.owner, status: 'confirmed' });
    console.log('booked', item.title, day(5).toISOString().slice(0, 10), 'to', day(8).toISOString().slice(0, 10));
  }
  await mongoose.disconnect();
})();