import mongoose from 'mongoose';
import Product from '../models/Product.js';

const sampleProducts = [
  { name: 'NovaBook 14', brand: 'Nova', category: 'Laptop', price: 46999, description: '14-inch everyday laptop with 16 GB RAM and 512 GB SSD.' },
  { name: 'PixelWave S', brand: 'PixelWave', category: 'Phone', price: 18999, description: '6.5-inch smartphone with 128 GB storage and a 5000 mAh battery.' },
  { name: 'SoundBeat Pro', brand: 'SoundBeat', category: 'Audio', price: 2999, description: 'Wireless headphones with noise isolation and up to 30 hours battery.' },
  { name: 'FitTrack Lite', brand: 'FitTrack', category: 'Wearable', price: 2499, description: 'Fitness band with activity tracking and water resistance.' }
];

export async function connectDB() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is missing from backend/.env');
  await mongoose.connect(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 10000,
    autoIndex: process.env.NODE_ENV !== 'production'
  });
  console.log('MongoDB connected');

  // Seed demo catalogue only when the collection is empty.
  if (await Product.countDocuments() === 0) {
    await Product.insertMany(sampleProducts);
    console.log('Sample product catalogue inserted');
  }
}
