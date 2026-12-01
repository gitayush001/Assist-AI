import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Product from '../models/Product.js';
import Conversation from '../models/Conversation.js';
import Ticket from '../models/Ticket.js';
import Order from '../models/Order.js';
import mongoose from 'mongoose';
import { randomBytes } from 'node:crypto';
import { auth, adminOnly } from '../middleware/auth.js';
import { answerQuestion } from '../services/aiService.js';

const router = Router();

// console.log('Bootstrap request received');
// console.log('Database:', mongoose.connection.name);
// console.log('Admin count:', await User.countDocuments({ role: 'admin' }));

function createToken(user) {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must contain at least 32 characters.');
  }
  return jwt.sign({ id: user.id, role: user.role, name: user.name }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '2h', algorithm: 'HS256'
  });
}
function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

// Public registration always creates a customer. Role cannot be supplied by the client.
router.post('/auth/register', async (req, res, next) => {
  try {
    const { name, email, password } = req.body || {};
    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
      return res.status(400).json({ message: 'Name must contain 2 to 80 characters.' });
    }
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return res.status(400).json({ message: 'Enter a valid email address.' });
    }
    if (typeof password !== 'string' || password.length < 8 || password.length > 72) {
      return res.status(400).json({ message: 'Password must contain 8 to 72 characters.' });
    }
    const normalizedEmail = email.toLowerCase().trim();
    if (await User.exists({ email: normalizedEmail })) return res.status(409).json({ message: 'Email is already registered.' });
    const user = await User.create({ name: name.trim(), email: normalizedEmail, passwordHash: await bcrypt.hash(password, 12), role: 'customer' });
    res.status(201).json({ token: createToken(user), user: publicUser(user) });
  } catch (error) { next(error); }
});

// One-time administrator bootstrap. Set ADMIN_SETUP_KEY in backend/.env and call this endpoint once.
router.post('/auth/bootstrap-admin', async (req, res, next) => {
  try {
    const configuredKey = process.env.ADMIN_SETUP_KEY;
    if (!configuredKey || configuredKey.length < 24) return res.status(404).json({ message: 'Admin setup is not enabled.' });
    if (req.headers['x-admin-setup-key'] !== configuredKey) return res.status(403).json({ message: 'Invalid setup key.' });
    if (await User.exists({ role: 'admin' })) return res.status(409).json({ message: 'An administrator already exists. Admin setup is closed.' });

    const { name, email, password } = req.body || {};
    if (typeof name !== 'string' || name.trim().length < 2 || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || typeof password !== 'string' || password.length < 12 || password.length > 72) {
      return res.status(400).json({ message: 'Provide a name, valid email and an admin password of at least 12 characters.' });
    }
    const normalizedEmail = email.toLowerCase().trim();
    if (await User.exists({ email: normalizedEmail })) return res.status(409).json({ message: 'This email is already registered as a customer.' });
    const admin = await User.create({ name: name.trim(), email: normalizedEmail, passwordHash: await bcrypt.hash(password, 12), role: 'admin' });
    res.status(201).json({ message: 'First administrator created. Remove ADMIN_SETUP_KEY from backend/.env and restart the server.', token: createToken(admin), user: publicUser(admin) });
  } catch (error) { next(error); }
});

router.post('/auth/login', async (req, res, next) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.toLowerCase().trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) return res.status(400).json({ message: 'Email and password are required.' });
    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user || !user.isActive || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ message: 'Email or password is incorrect.' });
    }
    res.json({ token: createToken(user), user: publicUser(user) });
  } catch (error) { next(error); }
});

router.get('/auth/me', auth, async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user || !user.isActive) return res.status(401).json({ message: 'Account is unavailable. Please sign in again.' });
    res.json({ user: publicUser(user) });
  } catch (error) { next(error); }
});

router.get('/products', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    const filter = q ? { $or: [{ name: new RegExp(escapeRegex(q), 'i') }, { category: new RegExp(escapeRegex(q), 'i') }, { description: new RegExp(escapeRegex(q), 'i') }] } : {};
    res.json(await Product.find(filter).sort({ createdAt: -1 }).limit(50));
  } catch (error) { next(error); }
});
function escapeRegex(value) { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// -------------------- Admin dashboard and catalogue management --------------------
router.get('/admin/dashboard', auth, adminOnly, async (_req, res, next) => {
  try {
    const [customers, products, orders, openTickets, recentOrders, recentTickets] = await Promise.all([
      User.countDocuments({ role: 'customer' }),
      Product.countDocuments(),
      Order.countDocuments(),
      Ticket.countDocuments({ status: { $in: ['open', 'in_progress'] } }),
      Order.find().populate('userId', 'name email').sort({ createdAt: -1 }).limit(5).lean(),
      Ticket.find().populate('userId', 'name email').sort({ updatedAt: -1 }).limit(5).lean()
    ]);
    const orderValue = await Order.aggregate([
      { $match: { status: { $ne: 'cancelled' } } },
      { $group: { _id: null, total: { $sum: '$total' } } }
    ]);
    res.json({
      counts: { customers, products, orders, openTickets },
      orderValueTotal: orderValue[0]?.total || 0,
      recentOrders,
      recentTickets
    });
  } catch (error) { next(error); }
});

router.get('/admin/customers', auth, adminOnly, async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    const filter = { role: 'customer' };
    if (q) {
      const safe = escapeRegex(q);
      filter.$or = [{ name: new RegExp(safe, 'i') }, { email: new RegExp(safe, 'i') }];
    }
    const customers = await User.find(filter).select('name email isActive createdAt').sort({ createdAt: -1 }).limit(200).lean();
    res.json(customers);
  } catch (error) { next(error); }
});

function validateProductInput(body = {}) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const category = typeof body.category === 'string' ? body.category.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const brand = typeof body.brand === 'string' ? body.brand.trim() : '';
  const price = Number(body.price);
  if (name.length < 2 || name.length > 120) return { error: 'Product name must contain 2 to 120 characters.' };
  if (!category || category.length > 80) return { error: 'Enter a product category up to 80 characters.' };
  if (!Number.isFinite(price) || price < 0 || price > 100000000) return { error: 'Enter a valid product price.' };
  if (description.length > 2000 || brand.length > 80) return { error: 'Brand or description is too long.' };
  return { value: { name, category, price: Number(price.toFixed(2)), description, brand } };
}

router.post('/admin/products', auth, adminOnly, async (req, res, next) => {
  try {
    const checked = validateProductInput(req.body);
    if (checked.error) return res.status(400).json({ message: checked.error });
    const product = await Product.create(checked.value);
    res.status(201).json(product);
  } catch (error) { next(error); }
});

router.patch('/admin/products/:id', auth, adminOnly, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid product ID.' });
    const checked = validateProductInput(req.body);
    if (checked.error) return res.status(400).json({ message: checked.error });
    const product = await Product.findByIdAndUpdate(req.params.id, checked.value, { new: true, runValidators: true });
    if (!product) return res.status(404).json({ message: 'Product not found.' });
    res.json(product);
  } catch (error) { next(error); }
});

router.delete('/admin/products/:id', auth, adminOnly, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid product ID.' });
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ message: 'Product not found.' });
    if (await Order.exists({ 'items.productId': product._id })) {
      return res.status(409).json({ message: 'This product is linked to an existing order and cannot be deleted.' });
    }
    await product.deleteOne();
    res.json({ message: 'Product deleted successfully.' });
  } catch (error) { next(error); }
});

router.post('/chat', auth, async (req, res, next) => {
  try {
    const question = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const conversationId = typeof req.body?.conversationId === 'string' ? req.body.conversationId.trim() : '';
    if (!question || question.length > 1500) return res.status(400).json({ message: 'Enter a message up to 1500 characters.' });

    let conversation = null;
    if (conversationId) {
      if (!mongoose.isValidObjectId(conversationId)) return res.status(400).json({ message: 'Invalid conversation ID.' });
      conversation = await Conversation.findOne({ _id: conversationId, userId: req.user.id });
      if (!conversation) return res.status(404).json({ message: 'Conversation not found.' });
    }

    const history = conversation ? conversation.messages.slice(-12).map((message) => ({
      role: message.role,
      content: message.content
    })) : [];
    const products = await Product.find().limit(100).lean();

    // Only retrieve orders owned by the authenticated user. Never accept a customer ID
    // from the request body for AI order context.
    const requestedOrderNumber = question.match(/\bORD-\d{8}-[A-Z0-9]+\b/i)?.[0]?.toUpperCase();
    const orderFilter = { userId: req.user.id };
    if (requestedOrderNumber) orderFilter.orderNumber = requestedOrderNumber;

    const customerOrders = await Order.find(orderFilter)
      .sort({ createdAt: -1 })
      .limit(10)
      .select('orderNumber items subtotal shippingFee total status paymentStatus trackingNumber carrier estimatedDelivery trackingEvents createdAt')
      .lean();

    // Pass only support-relevant order fields to the AI service; do not expose
    // delivery addresses, phone numbers, internal IDs, or other customers' data.
    const orderContext = customerOrders.map((order) => ({
      orderNumber: order.orderNumber,
      items: (order.items || []).map((item) => ({
        name: item.name,
        quantity: item.quantity,
        unitPrice: item.unitPrice
      })),
      subtotal: order.subtotal,
      shippingFee: order.shippingFee,
      total: order.total,
      status: order.status,
      paymentStatus: order.paymentStatus,
      trackingNumber: order.trackingNumber,
      carrier: order.carrier,
      estimatedDelivery: order.estimatedDelivery,
      trackingEvents: (order.trackingEvents || []).slice(-5).map((event) => ({
        status: event.status,
        description: event.description,
        location: event.location,
        eventAt: event.eventAt
      }))
    }));

    let aiResult;
    try { aiResult = await answerQuestion(question, products, history, orderContext); }
    catch (error) {
      console.error('AI service orchestration error:', error.message);
      aiResult = {
        reply: 'The AI service is temporarily unavailable. Please try again later or create a support ticket.',
        provider: 'unavailable',
        demoMode: true
      };
    }
    const reply = aiResult.reply;

    if (!conversation) conversation = new Conversation({ userId: req.user.id, messages: [] });
    conversation.messages.push(
      { role: 'user', content: question },
      { role: 'assistant', content: reply }
    );
    // Keep recent messages so a long-running chat does not grow without limit.
    if (conversation.messages.length > 40) conversation.messages = conversation.messages.slice(-40);
    await conversation.save();

    res.json({
      reply,
      conversationId: conversation.id,
      demoMode: aiResult.demoMode,
      provider: aiResult.provider
    });
  } catch (error) { next(error); }
});

router.get('/conversations', auth, async (req, res, next) => {
  try { res.json(await Conversation.find({ userId: req.user.id }).sort({ updatedAt: -1 }).limit(50)); }
  catch (error) { next(error); }
});


// Customer checkout. Prices and product names are always read from the database.
router.post('/orders', auth, async (req, res, next) => {
  try {
    const { items, shippingAddress } = req.body || {};
    if (!Array.isArray(items) || items.length < 1 || items.length > 30) {
      return res.status(400).json({ message: 'Add between 1 and 30 order items.' });
    }
    const requiredAddress = ['recipient', 'phone', 'addressLine', 'city', 'state', 'postalCode'];
    if (!shippingAddress || requiredAddress.some(key => typeof shippingAddress[key] !== 'string' || !shippingAddress[key].trim())) {
      return res.status(400).json({ message: 'Complete all required delivery address fields.' });
    }
    const customer = await User.findById(req.user.id).select('_id role isActive').lean();
    if (!customer || customer.role !== 'customer' || customer.isActive === false) {
      return res.status(403).json({ message: 'An active customer account is required to place an order.' });
    }

    const orderItems = [];
    for (const item of items) {
      if (!mongoose.isValidObjectId(item?.productId)) {
        return res.status(400).json({ message: 'Every cart item must contain a valid productId.' });
      }
      const quantity = Number(item.quantity);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
        return res.status(400).json({ message: 'Item quantity must be between 1 and 100.' });
      }
      const product = await Product.findById(item.productId).lean();
      if (!product) return res.status(404).json({ message: 'A product in your cart is no longer available.' });
      orderItems.push({ productId: product._id, name: product.name, quantity, unitPrice: Number(product.price) });
    }

    const subtotal = Number(orderItems.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0).toFixed(2));
    const shippingFee = 50;
    const orderNumber = `ORD-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${randomBytes(3).toString('hex').toUpperCase()}`;
    const order = await Order.create({
      orderNumber, userId: customer._id, items: orderItems, subtotal, shippingFee,
      total: Number((subtotal + shippingFee).toFixed(2)),
      shippingAddress: {
        recipient: shippingAddress.recipient.trim(), phone: shippingAddress.phone.trim(),
        addressLine: shippingAddress.addressLine.trim(), city: shippingAddress.city.trim(),
        state: shippingAddress.state.trim(), postalCode: shippingAddress.postalCode.trim(),
        country: typeof shippingAddress.country === 'string' && shippingAddress.country.trim() ? shippingAddress.country.trim() : 'India'
      },
      trackingEvents: [{ status: 'pending', description: 'Order has been placed successfully.', location: 'Order processing centre' }]
    });
    res.status(201).json(order);
  } catch (error) { next(error); }
});

// Customer order endpoints. Every query is scoped to the authenticated customer.
router.get('/orders', auth, async (req, res, next) => {
  try {
    const orders = await Order.find({ userId: req.user.id }).sort({ createdAt: -1 }).limit(100).lean();
    res.json(orders);
  } catch (error) { next(error); }
});

router.get('/orders/:orderNumber', auth, async (req, res, next) => {
  try {
    const orderNumber = String(req.params.orderNumber || '').trim().toUpperCase();
    const order = await Order.findOne({ orderNumber, userId: req.user.id }).lean();
    if (!order) return res.status(404).json({ message: 'Order not found.' });
    res.json(order);
  } catch (error) { next(error); }
});

// Admin order management. Orders are created from real product records and prices.
router.get('/admin/orders', auth, adminOnly, async (_req, res, next) => {
  try {
    const orders = await Order.find().populate('userId', 'name email').sort({ createdAt: -1 }).limit(300).lean();
    res.json(orders);
  } catch (error) { next(error); }
});


router.post('/admin/orders', auth, adminOnly, async (req, res, next) => {
  try {
    const {
      customerId,
      items,
      shippingFee = 0,
      shippingAddress = {},
      estimatedDelivery = null
    } = req.body || {};

    // Validate customer ID
    if (!mongoose.isValidObjectId(customerId)) {
      return res.status(400).json({
        message: 'A valid customerId is required.'
      });
    }

    // Find customer
    console.log('Customer ID received:', customerId);
    console.log('Connected database:', mongoose.connection.name);

    const customer = await User.findById(customerId)
      .select('_id name email role isActive')
      .lean();

    console.log('Customer record:', customer);

    if (!customer) {
      return res.status(404).json({
        message: 'Customer ID does not exist.'
      });
    }

    if (customer.role !== 'customer') {
      return res.status(400).json({
        message: 'The provided user is not a customer.'
      });
    }

    // Missing isActive means active for older records.
    if (customer.isActive === false) {
      return res.status(403).json({
        message: 'This customer account is inactive.'
      });
    }

    // Validate order items
    if (!Array.isArray(items) || items.length === 0 || items.length > 30) {
      return res.status(400).json({
        message: 'Add between 1 and 30 order items.'
      });
    }

    if (
      !Number.isFinite(Number(shippingFee)) ||
      Number(shippingFee) < 0 ||
      Number(shippingFee) > 100000
    ) {
      return res.status(400).json({
        message: 'Invalid shipping fee.'
      });
    }

    const orderItems = [];

    for (const item of items) {
      if (!mongoose.isValidObjectId(item?.productId)) {
        return res.status(400).json({
          message: 'Every item must contain a valid productId.'
        });
      }

      const quantity = Number(item.quantity);

      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
        return res.status(400).json({
          message: 'Item quantity must be between 1 and 100.'
        });
      }

      console.log('Product ID received:', item.productId);
      console.log('Product collection:', Product.collection.name);
      console.log('Product database:', Product.db.name);


      const product = await Product.findById(item.productId).lean();

      if (!product) {
        return res.status(404).json({
          message: 'One of the selected products was not found.'
        });
      }

      orderItems.push({
        productId: product._id,
        name: product.name,
        quantity,
        unitPrice: Number(product.price)
      });
    }

    // Calculate total
    const subtotal = Number(
      orderItems.reduce(
        (sum, item) => sum + item.quantity * item.unitPrice,
        0
      ).toFixed(2)
    );

    const fee = Number(Number(shippingFee).toFixed(2));

    const orderNumber = `ORD-${new Date()
      .toISOString()
      .slice(0, 10)
      .replaceAll('-', '')}-${randomBytes(3)
        .toString('hex')
        .toUpperCase()}`;

    // Create order
    const order = await Order.create({
      orderNumber,
      userId: customer._id,
      items: orderItems,
      subtotal,
      shippingFee: fee,
      total: Number((subtotal + fee).toFixed(2)),
      shippingAddress,
      estimatedDelivery: estimatedDelivery
        ? new Date(estimatedDelivery)
        : null,
      trackingEvents: [
        {
          status: 'pending',
          description: 'Order has been created.',
          location: 'Order processing centre'
        }
      ]
    });

    res.status(201).json(order);

  } catch (error) {
    next(error);
  }
});


router.patch('/admin/orders/:id/status', auth, adminOnly, async (req, res, next) => {
  try {
    const allowed = ['pending', 'confirmed', 'processing', 'shipped', 'out_for_delivery', 'delivered', 'cancelled'];
    const { status, description, location, trackingNumber, carrier, estimatedDelivery } = req.body || {};
    if (!allowed.includes(status)) return res.status(400).json({ message: 'Invalid order status.' });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid order ID.' });
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found.' });
    if (order.status === 'delivered' || order.status === 'cancelled') return res.status(409).json({ message: 'Delivered or cancelled orders cannot be updated.' });
    if (typeof trackingNumber === 'string') order.trackingNumber = trackingNumber.trim().slice(0, 100);
    if (typeof carrier === 'string') order.carrier = carrier.trim().slice(0, 100);
    if (estimatedDelivery !== undefined) {
      const date = estimatedDelivery ? new Date(estimatedDelivery) : null;
      if (date && Number.isNaN(date.getTime())) return res.status(400).json({ message: 'Invalid estimated delivery date.' });
      order.estimatedDelivery = date;
    }
    order.status = status;
    order.trackingEvents.push({
      status,
      description: typeof description === 'string' && description.trim() ? description.trim().slice(0, 300) : `Order status updated to ${status.replaceAll('_', ' ')}.`,
      location: typeof location === 'string' ? location.trim().slice(0, 160) : ''
    });
    await order.save();
    res.json(order);
  } catch (error) { next(error); }
});

// -------------------- Support ticket workflow --------------------
router.post('/tickets', auth, async (req, res, next) => {
  try {
    const { subject, description, priority } = req.body || {};
    if (typeof subject !== 'string' || !subject.trim() || subject.trim().length > 120 ||
        typeof description !== 'string' || !description.trim() || description.trim().length > 3000) {
      return res.status(400).json({ message: 'Subject (max 120 characters) and description (max 3000 characters) are required.' });
    }
    const selectedPriority = ['low', 'medium', 'high'].includes(priority) ? priority : 'medium';
    const ticket = await Ticket.create({
      userId: req.user.id,
      subject: subject.trim(),
      description: description.trim(),
      priority: selectedPriority,
      messages: [{
        senderId: req.user.id,
        senderRole: req.user.role,
        senderName: req.user.name || 'Customer',
        message: description.trim()
      }]
    });
    res.status(201).json(ticket);
  } catch (error) { next(error); }
});

router.get('/tickets', auth, async (req, res, next) => {
  try {
    res.json(await Ticket.find({ userId: req.user.id }).sort({ updatedAt: -1 }).limit(100).lean());
  } catch (error) { next(error); }
});

router.post('/tickets/:id/messages', auth, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid ticket ID.' });
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!message || message.length > 3000) return res.status(400).json({ message: 'Reply must contain 1 to 3000 characters.' });
    const ticket = await Ticket.findOne({ _id: req.params.id, userId: req.user.id });
    if (!ticket) return res.status(404).json({ message: 'Ticket not found.' });
    ticket.messages.push({ senderId: req.user.id, senderRole: req.user.role, senderName: req.user.name || 'Customer', message });
    if (ticket.status === 'resolved') ticket.status = 'open';
    await ticket.save();
    res.json(ticket);
  } catch (error) { next(error); }
});

router.get('/admin/tickets', auth, adminOnly, async (_req, res, next) => {
  try {
    res.json(await Ticket.find().populate('userId', 'name email').sort({ updatedAt: -1 }).limit(300).lean());
  } catch (error) { next(error); }
});

router.post('/admin/tickets/:id/messages', auth, adminOnly, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid ticket ID.' });
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!message || message.length > 3000) return res.status(400).json({ message: 'Reply must contain 1 to 3000 characters.' });
    const ticket = await Ticket.findById(req.params.id);
    if (!ticket) return res.status(404).json({ message: 'Ticket not found.' });
    ticket.messages.push({ senderId: req.user.id, senderRole: 'admin', senderName: req.user.name || 'Support Team', message });
    if (ticket.status === 'open') ticket.status = 'in_progress';
    await ticket.save();
    res.json(ticket);
  } catch (error) { next(error); }
});

router.patch('/admin/tickets/:id', auth, adminOnly, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid ticket ID.' });
    const updates = {};
    if (req.body?.status !== undefined) {
      if (!['open', 'in_progress', 'resolved'].includes(req.body.status)) return res.status(400).json({ message: 'Invalid ticket status.' });
      updates.status = req.body.status;
    }
    if (req.body?.priority !== undefined) {
      if (!['low', 'medium', 'high'].includes(req.body.priority)) return res.status(400).json({ message: 'Invalid ticket priority.' });
      updates.priority = req.body.priority;
    }
    if (!Object.keys(updates).length) return res.status(400).json({ message: 'Provide a valid status or priority update.' });
    const ticket = await Ticket.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
    if (!ticket) return res.status(404).json({ message: 'Ticket not found.' });
    res.json(ticket);
  } catch (error) { next(error); }
});

export default router;
