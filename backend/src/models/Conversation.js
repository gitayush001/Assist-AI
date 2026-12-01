import mongoose from 'mongoose';
const conversationSchema = new mongoose.Schema({ userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, messages: [{ role: { type: String, enum: ['user', 'assistant'] }, content: String, createdAt: { type: Date, default: Date.now } }] }, { timestamps: true });
export default mongoose.model('Conversation', conversationSchema);
