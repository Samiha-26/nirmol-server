import crypto from 'crypto';
import mongoose from 'mongoose';
import 'dotenv/config';
import { connectDB, getNativeDb } from './config/db.js';
import WasteCategory from './models/WasteCategory.js';
import ServiceArea from './models/ServiceArea.js';
import RecyclingCenter from './models/RecyclingCenter.js';
import CollectionRequest from './models/CollectionRequest.js';
import Payment from './models/Payment.js';
import Notification from './models/Notification.js';

function hashPasswordBetterAuth(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = crypto.scryptSync(password.normalize('NFKC'), salt, 64, {
    N: 16384,
    r: 16,
    p: 1,
    maxmem: 128 * 16384 * 16 * 2,
  });
  return `${salt}:${key.toString('hex')}`;
}

async function upsertDemoUser(db, { name, email, password, phone, role, address = '' }) {
  const usersCol = db.collection('user');
  const accountsCol = db.collection('account');

  let user = await usersCol.findOne({ email });
  const now = new Date();

  if (!user) {
    const _id = new mongoose.Types.ObjectId();
    user = {
      _id,
      name,
      email,
      emailVerified: true,
      phone,
      address,
      image: '',
      role,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    await usersCol.insertOne(user);

    await accountsCol.insertOne({
      _id: new mongoose.Types.ObjectId(),
      accountId: String(_id),
      providerId: 'credential',
      userId: _id,
      password: hashPasswordBetterAuth(password),
      createdAt: now,
      updatedAt: now,
    });
    console.log(`Created ${role} user: ${email}`);
  } else {
    await usersCol.updateOne(
      { _id: user._id },
      { $set: { role, phone, isActive: true, updatedAt: now } }
    );
    console.log(`Verified existing ${role} user: ${email}`);
  }

  return { ...user, id: String(user._id) };
}

async function seed() {
  await connectDB();
  const db = getNativeDb();

  // 1. Seed Demo Users (Admin, Operator, Customer)
  const admin = await upsertDemoUser(db, {
    name: 'System Admin',
    email: 'admin@nirmol.com.bd',
    password: 'Admin@1234',
    phone: '+880 1711-000100',
    role: 'admin',
  });

  const operator = await upsertDemoUser(db, {
    name: 'Rafiqul Islam',
    email: 'operator@nirmol.com.bd',
    password: 'Operator@1234',
    phone: '+880 1711-000200',
    role: 'operator',
  });

  const customer = await upsertDemoUser(db, {
    name: 'Tanvir Ahmed',
    email: 'customer@nirmol.com.bd',
    password: 'Customer@1234',
    phone: '+880 1711-000300',
    role: 'customer',
    address: 'House 42, Road 9/A, Dhanmondi, Dhaka 1209',
  });

  // 2. Seed Waste Categories
  const categoryData = [
    {
      name: 'HDPE & Plastics',
      description: 'Clean PET bottles, detergent jugs, food-grade containers, and rigid household plastics.',
      examples: ['Beverage bottles', 'Oil jerrycans', 'Detergent containers', 'Milk jugs'],
      preparationRule: 'Rinsed, caps removed, dry',
      image: 'https://images.unsplash.com/photo-1611284446314-60a58ac0deb9?auto=format&fit=crop&w=800&q=80',
      pricePerKg: 18,
      isActive: true,
    },
    {
      name: 'Paper & Board',
      description: 'Dry corrugated shipping cartons, office paper, books, and kraft packaging.',
      examples: ['Corrugated boxes', 'A4 office paper', 'Newspapers', 'Kraft bags'],
      preparationRule: 'Flattened, tied, free of moisture',
      image: 'https://images.unsplash.com/photo-1585351923007-bf6a01cb19de?auto=format&fit=crop&w=800&q=80',
      pricePerKg: 12,
      isActive: true,
    },
    {
      name: 'E-Waste & Tech',
      description: 'End-of-life electronics, laptops, circuit boards, power supplies, and copper cabling.',
      examples: ['Laptops', 'UPS batteries', 'Chargers', 'Circuit boards'],
      preparationRule: 'Batteries isolated in separate pouch',
      image: 'https://images.unsplash.com/photo-1550009158-9ebf69173e03?auto=format&fit=crop&w=800&q=80',
      pricePerKg: 85,
      isActive: true,
    },
    {
      name: 'Metal & Glass',
      description: 'Aluminum beverage cans, clean steel food tins, and sorted clear or amber glass bottles.',
      examples: ['Aluminum cans', 'Steel food tins', 'Clear glass bottles', 'Amber glass jars'],
      preparationRule: 'Emptied and sorted by material',
      image: 'https://images.unsplash.com/photo-1532996122724-e3c354a0b15b?auto=format&fit=crop&w=800&q=80',
      pricePerKg: 22,
      isActive: true,
    },
    {
      name: 'Organic & Kitchen Compost',
      description: 'Segregated kitchen peels, vegetable scraps, tea leaves, and garden trimmings for urban composting.',
      examples: ['Fruit & vegetable peels', 'Tea leaves & coffee grounds', 'Dry garden leaves', 'Eggshells'],
      preparationRule: 'Drained of excess liquid in sealed bucket',
      image: 'https://images.unsplash.com/photo-1542601906990-b4d3fb778b09?auto=format&fit=crop&w=800&q=80',
      pricePerKg: 10,
      isActive: true,
    },
    {
      name: 'Textiles & Garment Scraps',
      description: 'Clean cotton offcuts, worn household clothes, bedsheets, and garment-factory fabric remnants.',
      examples: ['Cotton garments', 'Denim scraps', 'Old curtains & linens', 'Tailoring offcuts'],
      preparationRule: 'Clean, dry, and bundled in cloth or sack',
      image: 'https://images.unsplash.com/photo-1523381210434-271e8be1f52b?auto=format&fit=crop&w=800&q=80',
      pricePerKg: 16,
      isActive: true,
    },
    {
      name: 'Cardboard & Bulk Packaging',
      description: 'Heavy-duty retail cartons, e-commerce delivery boxes, and commercial warehouse board.',
      examples: ['Delivery cartons', 'Appliance boxes', 'Kraft paper rolls', 'Egg trays'],
      preparationRule: 'Flattened, tape removed, stacked dry',
      image: 'https://images.unsplash.com/photo-1607166452427-7e4477079cb9?auto=format&fit=crop&w=800&q=80',
      pricePerKg: 14,
      isActive: true,
    },
    {
      name: 'Batteries & Small Appliances',
      description: 'Used AA/AAA cells, power banks, LED bulbs, irons, and small kitchen electronics for safe recovery.',
      examples: ['Dry-cell batteries', 'Power banks', 'LED bulbs', 'Electric kettles & irons'],
      preparationRule: 'Terminals taped, packed in dry pouch',
      image: 'https://images.unsplash.com/photo-1619641805634-b867f535071c?auto=format&fit=crop&w=800&q=80',
      pricePerKg: 65,
      isActive: true,
    },
  ];

  const categories = {};
  for (const cat of categoryData) {
    const doc = await WasteCategory.findOneAndUpdate(
      { name: cat.name },
      { $setOnInsert: cat },
      { upsert: true, new: true }
    );
    categories[cat.name] = doc;
  }

  // 3. Seed Active Service Areas
  const areaData = [
    { name: 'Dhanmondi', cityOrDistrict: 'Dhaka', description: 'Residential & commercial daily morning/afternoon slots.' },
    { name: 'Banani', cityOrDistrict: 'Dhaka', description: 'Office & apartment scheduled pickup zone.' },
    { name: 'Mirpur 10', cityOrDistrict: 'Dhaka', description: 'Household dry-waste collection route.' },
    { name: 'Uttara Sector 7', cityOrDistrict: 'Dhaka', description: 'North Dhaka residential pickup route.' },
    { name: 'Chashara', cityOrDistrict: 'Narayanganj', description: 'Commercial & residential hub coverage.' },
    { name: 'Agrabad', cityOrDistrict: 'Chattogram', description: 'Port-city commercial & office pickups.' },
    { name: 'Zindabazar', cityOrDistrict: 'Sylhet', description: 'Central Sylhet scheduled collection.' },
    { name: 'Shaheb Bazar', cityOrDistrict: 'Rajshahi', description: 'Rajshahi city dry recyclables route.' },
    { name: 'Sonadanga', cityOrDistrict: 'Khulna', description: 'Khulna residential & retail pickups.' },
  ];

  const areas = {};
  for (const area of areaData) {
    const doc = await ServiceArea.findOneAndUpdate(
      { name: area.name, cityOrDistrict: area.cityOrDistrict },
      { $setOnInsert: { ...area, isActive: true } },
      { upsert: true, new: true }
    );
    areas[area.name] = doc;
  }

  // 4. Seed Recycling Centers
  const centerData = [
    { name: 'Matuail Recovery Center, Dhaka', district: 'Dhaka', address: 'Matuail Eco Industrial Zone, Dhaka' },
    { name: 'Aminbazar Sorting Hub, Dhaka', district: 'Dhaka', address: 'Aminbazar Transfer Station, Savar' },
    { name: 'Chattogram Coastal Recovery Plant', district: 'Chattogram', address: 'Halishahar Industrial Area, Chattogram' },
    { name: 'Sylhet Green Materials Facility', district: 'Sylhet', address: 'South Surma Recycling Park, Sylhet' },
  ];

  const centers = {};
  for (const center of centerData) {
    const doc = await RecyclingCenter.findOneAndUpdate(
      { name: center.name },
      { $setOnInsert: { ...center, isActive: true } },
      { upsert: true, new: true }
    );
    centers[center.name] = doc;
  }

  // 5. Seed Sample Collection Requests (only if empty)
  const existingRequests = await CollectionRequest.countDocuments();
  if (existingRequests === 0) {
    const hdpe = categories['HDPE & Plastics'];
    const paper = categories['Paper & Board'];
    const ewaste = categories['E-Waste & Tech'];
    const metal = categories['Metal & Glass'];
    const dhanmondi = areas['Dhanmondi'];
    const banani = areas['Banani'];
    const matuail = centers['Matuail Recovery Center, Dhaka'];

    const completedReq = await CollectionRequest.create({
      requestNumber: 'REQ-2026-1031',
      customerId: customer.id,
      customerName: customer.name,
      customerEmail: customer.email,
      customerPhone: customer.phone,
      assignedOperatorId: operator.id,
      assignedOperatorName: operator.name,
      assignedOperatorEmail: operator.email,
      assignedOperatorPhone: operator.phone,
      items: [
        {
          categoryId: metal._id,
          categoryName: metal.name,
          unitPrice: metal.pricePerKg,
          estimatedWeight: 16,
          actualWeight: 18,
          recyclableWeight: 17.2,
          nonRecyclableWeight: 0.8,
          recyclingCenterId: matuail._id,
          recyclingCenterName: matuail.name,
          processingNotes: 'Aluminum cans baled; 0.8 kg contaminated labels removed.',
          processingStatus: 'PROCESSED',
          processedAt: new Date(Date.now() - 4 * 86400000),
        },
      ],
      serviceAreaId: dhanmondi._id,
      areaName: dhanmondi.name,
      cityOrDistrict: dhanmondi.cityOrDistrict,
      pickupAddress: 'House 42, Road 9/A, Dhanmondi, Dhaka 1209',
      preferredDate: new Date(Date.now() - 7 * 86400000),
      preferredTimeSlot: '08:00 - 11:00 (Morning)',
      scheduledDate: new Date(Date.now() - 6 * 86400000),
      scheduledTimeSlot: '08:00 - 11:00 (Morning)',
      collectedAt: new Date(Date.now() - 6 * 86400000),
      collectionNotes: 'Weighed on calibrated digital truck scale.',
      totalEstimatedWeight: 16,
      totalActualWeight: 18,
      estimatedFee: 352,
      finalFee: 396,
      status: 'COMPLETED',
      paymentStatus: 'PAID',
      statusHistory: [
        { status: 'REQUESTED', note: 'Submitted by customer', updatedBy: customer.id },
        { status: 'APPROVED', note: 'Assigned to Rafiqul Islam', updatedBy: admin.id },
        { status: 'SCHEDULED', note: 'Pickup confirmed', updatedBy: operator.id },
        { status: 'COLLECTED', note: 'Collected 18 kg on site', updatedBy: operator.id },
        { status: 'AWAITING_PAYMENT', note: 'Final fee ৳396.00', updatedBy: operator.id },
        { status: 'PAID', note: 'Verified Stripe payment', updatedBy: customer.id },
        { status: 'COMPLETED', note: 'Sorted and recycled at Matuail Recovery Center', updatedBy: operator.id },
      ],
    });

    await Payment.create({
      requestId: completedReq._id,
      requestNumber: completedReq.requestNumber,
      customerId: customer.id,
      customerEmail: customer.email,
      stripeSessionId: 'cs_test_seed_1031',
      transactionId: 'pi_3Q9xLm2eZvKYlo2C',
      amount: 396,
      currency: 'bdt',
      method: 'Stripe Card',
      status: 'PAID',
      paidAt: new Date(Date.now() - 5 * 86400000),
    });

    // AWAITING_PAYMENT request (ready to test Stripe checkout!)
    await CollectionRequest.create({
      requestNumber: 'REQ-2026-1042',
      customerId: customer.id,
      customerName: customer.name,
      customerEmail: customer.email,
      customerPhone: customer.phone,
      assignedOperatorId: operator.id,
      assignedOperatorName: operator.name,
      assignedOperatorEmail: operator.email,
      assignedOperatorPhone: operator.phone,
      items: [
        {
          categoryId: hdpe._id,
          categoryName: hdpe.name,
          unitPrice: hdpe.pricePerKg,
          estimatedWeight: 12,
          actualWeight: 15,
          processingStatus: 'PENDING',
        },
        {
          categoryId: paper._id,
          categoryName: paper.name,
          unitPrice: paper.pricePerKg,
          estimatedWeight: 10,
          actualWeight: 10,
          processingStatus: 'PENDING',
        },
      ],
      serviceAreaId: dhanmondi._id,
      areaName: dhanmondi.name,
      cityOrDistrict: dhanmondi.cityOrDistrict,
      pickupAddress: 'House 42, Road 9/A, Dhanmondi, Dhaka 1209',
      preferredDate: new Date(Date.now() - 2 * 86400000),
      preferredTimeSlot: '08:00 - 11:00 (Morning)',
      scheduledDate: new Date(Date.now() - 1 * 86400000),
      scheduledTimeSlot: '08:00 - 11:00 (Morning)',
      collectedAt: new Date(Date.now() - 1 * 86400000),
      collectionNotes: 'Dry sorted bags verified at gate.',
      totalEstimatedWeight: 22,
      totalActualWeight: 25,
      estimatedFee: 336,
      finalFee: 390,
      status: 'AWAITING_PAYMENT',
      paymentStatus: 'UNPAID',
      statusHistory: [
        { status: 'REQUESTED', note: 'Submitted by customer', updatedBy: customer.id },
        { status: 'APPROVED', note: 'Assigned to Rafiqul Islam', updatedBy: admin.id },
        { status: 'SCHEDULED', note: 'Pickup confirmed', updatedBy: operator.id },
        { status: 'COLLECTED', note: 'Collected 25 kg on site', updatedBy: operator.id },
        { status: 'AWAITING_PAYMENT', note: 'Final fee ৳390.00 ready for Stripe', updatedBy: operator.id },
      ],
    });

    // PAID request (ready for Operator recycling screen!)
    const paidReq = await CollectionRequest.create({
      requestNumber: 'REQ-2026-1041',
      customerId: customer.id,
      customerName: customer.name,
      customerEmail: customer.email,
      customerPhone: customer.phone,
      assignedOperatorId: operator.id,
      assignedOperatorName: operator.name,
      assignedOperatorEmail: operator.email,
      assignedOperatorPhone: operator.phone,
      items: [
        {
          categoryId: metal._id,
          categoryName: metal.name,
          unitPrice: metal.pricePerKg,
          estimatedWeight: 28,
          actualWeight: 30,
          processingStatus: 'PENDING',
        },
      ],
      serviceAreaId: banani._id,
      areaName: banani.name,
      cityOrDistrict: banani.cityOrDistrict,
      pickupAddress: 'Plot 14, Road 11, Banani, Dhaka',
      preferredDate: new Date(Date.now() - 3 * 86400000),
      preferredTimeSlot: '11:00 - 14:00 (Midday)',
      scheduledDate: new Date(Date.now() - 2 * 86400000),
      scheduledTimeSlot: '11:00 - 14:00 (Midday)',
      collectedAt: new Date(Date.now() - 2 * 86400000),
      totalEstimatedWeight: 28,
      totalActualWeight: 30,
      estimatedFee: 616,
      finalFee: 660,
      status: 'PAID',
      paymentStatus: 'PAID',
      statusHistory: [
        { status: 'REQUESTED', note: 'Submitted by customer', updatedBy: customer.id },
        { status: 'APPROVED', note: 'Assigned to Rafiqul Islam', updatedBy: admin.id },
        { status: 'SCHEDULED', note: 'Pickup confirmed', updatedBy: operator.id },
        { status: 'COLLECTED', note: 'Collected 30 kg on site', updatedBy: operator.id },
        { status: 'AWAITING_PAYMENT', note: 'Final fee ৳660.00', updatedBy: operator.id },
        { status: 'PAID', note: 'Verified Stripe payment', updatedBy: customer.id },
      ],
    });

    await Payment.create({
      requestId: paidReq._id,
      requestNumber: paidReq.requestNumber,
      customerId: customer.id,
      customerEmail: customer.email,
      stripeSessionId: 'cs_test_seed_1041',
      transactionId: 'pi_3Q8pRt2eZvKYlo2A',
      amount: 660,
      currency: 'bdt',
      method: 'Stripe Card',
      status: 'PAID',
      paidAt: new Date(Date.now() - 1 * 86400000),
    });

    // REQUESTED pickup (ready for Admin approval!)
    await CollectionRequest.create({
      requestNumber: 'REQ-2026-1048',
      customerId: customer.id,
      customerName: customer.name,
      customerEmail: customer.email,
      customerPhone: customer.phone,
      items: [
        {
          categoryId: ewaste._id,
          categoryName: ewaste.name,
          unitPrice: ewaste.pricePerKg,
          estimatedWeight: 6.5,
          description: 'Old office monitors, chargers, and one dead UPS battery.',
          processingStatus: 'PENDING',
        },
      ],
      serviceAreaId: banani._id,
      areaName: banani.name,
      cityOrDistrict: banani.cityOrDistrict,
      pickupAddress: 'House 19, Road 7, Banani, Dhaka',
      preferredDate: new Date(Date.now() + 2 * 86400000),
      preferredTimeSlot: '14:00 - 17:00 (Afternoon)',
      totalEstimatedWeight: 6.5,
      estimatedFee: 552.5,
      status: 'REQUESTED',
      paymentStatus: 'UNPAID',
      statusHistory: [
        { status: 'REQUESTED', note: 'Submitted by customer', updatedBy: customer.id },
      ],
    });

    await Notification.create({
      userId: customer.id,
      title: 'Invoice Ready for REQ-2026-1042',
      message: 'Actual collected weight verified at 25.0 kg. Final fee: ৳390.00.',
      type: 'AWAITING_PAYMENT',
      requestNumber: 'REQ-2026-1042',
    });

    console.log('Seeded sample collection requests, payments, and notifications.');
  }

  console.log('\nSeed complete! Demo credentials:');
  console.log('  Admin:    admin@nirmol.com.bd / Admin@1234');
  console.log('  Operator: operator@nirmol.com.bd / Operator@1234');
  console.log('  Customer: customer@nirmol.com.bd / Customer@1234');

  await mongoose.disconnect();
  process.exit(0);
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
