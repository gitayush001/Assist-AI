import mongoose from 'mongoose';

const trackingEventSchema = new mongoose.Schema({
  status: { type: String, enum: ['pending', 'confirmed', 'processing', 'shipped', 'out_for_delivery', 'delivered', 'cancelled'], required: true },
  description: { type: String, required: true, trim: true, maxlength: 300 },
  location: { type: String, trim: true, maxlength: 160, default: '' },
  eventAt: { type: Date, default: Date.now }
}, { _id: false });

const orderItemSchema = new mongoose.Schema({
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  name: { type: String, required: true, trim: true },
  quantity: { type: Number, required: true, min: 1, max: 100 },
  unitPrice: { type: Number, required: true, min: 0 }
}, { _id: false });

const orderSchema = new mongoose.Schema({
  orderNumber: { type: String, required: true, unique: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  items: { type: [orderItemSchema], required: true, validate: v => v.length > 0 },
  subtotal: { type: Number, required: true, min: 0 },
  shippingFee: { type: Number, default: 0, min: 0 },
  total: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ['pending', 'confirmed', 'processing', 'shipped', 'out_for_delivery', 'delivered', 'cancelled'], default: 'pending', index: true },
  paymentStatus: { type: String, enum: ['pending', 'paid', 'failed', 'refunded'], default: 'pending' },
  trackingNumber: { type: String, trim: true, maxlength: 100, default: '' },
  carrier: { type: String, trim: true, maxlength: 100, default: '' },
  estimatedDelivery: { type: Date, default: null },
  shippingAddress: {
    recipient: { type: String, trim: true, maxlength: 100 },
    phone: { type: String, trim: true, maxlength: 25 },
    addressLine: { type: String, trim: true, maxlength: 250 },
    city: { type: String, trim: true, maxlength: 80 },
    state: { type: String, trim: true, maxlength: 80 },
    postalCode: { type: String, trim: true, maxlength: 20 },
    country: { type: String, trim: true, maxlength: 80, default: 'India' }
  },
  trackingEvents: { type: [trackingEventSchema], default: [] }
}, { timestamps: true, versionKey: false });

export default mongoose.model('Order', orderSchema);
