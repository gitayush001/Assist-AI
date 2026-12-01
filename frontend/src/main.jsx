import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
// Set VITE_API_URL in the hosting dashboard to the deployed backend API URL.
// The local URL remains the default for development.
const API = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/+$/, '');
function App() {
  const [token, setToken] = useState(localStorage.getItem('token') || '');
  const [user, setUser] = useState(JSON.parse(localStorage.getItem('user') || 'null'));
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [tab, setTab] = useState('chat');
  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);
  const [ticketSaving, setTicketSaving] = useState(false);
  const [cart, setCart] = useState([]);
  const [checkoutForm, setCheckoutForm] = useState({ recipient: '', phone: '', addressLine: '', city: '', state: '', postalCode: '', country: 'India' });
  const [placingOrder, setPlacingOrder] = useState(false);
  const [tickets, setTickets] = useState([]);
  const [ticketReply, setTicketReply] = useState({});
  const [ticketReplySaving, setTicketReplySaving] = useState('');
  const [adminStats, setAdminStats] = useState(null);
  const [adminCustomers, setAdminCustomers] = useState([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [productForm, setProductForm] = useState({ name: '', brand: '', category: '', price: '', description: '' });
  const [editingProduct, setEditingProduct] = useState('');
  const [productSaving, setProductSaving] = useState(false);
  const [orders, setOrders] = useState([]);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [adminOrders, setAdminOrders] = useState([]);
  const [adminOrdersLoading, setAdminOrdersLoading] = useState(false);
  const [orderSearch, setOrderSearch] = useState('');
  const [editingOrder, setEditingOrder] = useState(null);
  const [orderUpdate, setOrderUpdate] = useState({ status: 'confirmed', description: '', location: '', trackingNumber: '', carrier: '', estimatedDelivery: '' });
  const [savingOrder, setSavingOrder] = useState(false);
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState([{ role: 'assistant', content: 'Hi! I can help you explore products and answer basic support questions. What can I help with?' }]);
  const [conversationId, setConversationId] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [ticketForm, setTicketForm] = useState({ subject: '', description: '', priority: 'medium' });
  async function request(path, options = {}) {
    let response;
    try {
      response = await fetch(API + path, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(options.headers || {})
        }
      });
    } catch {
      throw new Error('Cannot reach the AssistAI server. Check that the backend is running and try again.');
    }

    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('application/json')
      ? await response.json().catch(() => ({}))
      : {};

    if (!response.ok) {
      if (response.status === 401 && token && !path.startsWith('/auth/')) {
        setToken('');
        setUser(null);
        setConversationId('');
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        setMessages([{ role: 'assistant', content: 'Your session has expired. Please sign in again.' }]);
      }
      const requestReference = data.requestId ? ` (Reference: ${data.requestId})` : '';
      throw new Error((data.message || `Request failed with status ${response.status}`) + requestReference);
    }
    return data;
  }
  useEffect(() => {
    request('/products')
      .then(setProducts)
      .catch(e => setNotice(e.message))
      .finally(() => setProductsLoading(false));
  }, []);
  async function authenticate(e) {
    e.preventDefault();
    if (authLoading) return;
    setNotice('');
    setAuthLoading(true);
    try {
      const data = await request(`/auth/${mode === 'login' ? 'login' : 'register'}`, { method: 'POST', body: JSON.stringify(form) });
      setToken(data.token); setUser(data.user); localStorage.setItem('token', data.token); localStorage.setItem('user', JSON.stringify(data.user)); setNotice('Signed in successfully.');
    } catch (e) { setNotice(e.message); }
    finally { setAuthLoading(false); }
  }
  function logout() { setToken(''); setUser(null); setConversationId(''); localStorage.removeItem('token'); localStorage.removeItem('user'); setMessages([{ role: 'assistant', content: 'You are signed out. Sign in to start chatting.' }]); }
  async function sendMessage(e) {
    e.preventDefault(); if (!message.trim() || busy) return;
    const text = message.trim(); setMessage(''); setMessages(m => [...m, { role: 'user', content: text }]); setBusy(true);
    try { const data = await request('/chat', { method: 'POST', body: JSON.stringify({ message: text, ...(conversationId ? { conversationId } : {}) }) }); setConversationId(data.conversationId || ''); setMessages(m => [...m, { role: 'assistant', content: data.reply }]); }
    catch (e) { setMessages(m => [...m, { role: 'assistant', content: e.message }]); }
    finally { setBusy(false); }
  }
  function addToCart(product) {
    setCart(current => {
      const found = current.find(item => item._id === product._id);
      return found ? current.map(item => item._id === product._id ? { ...item, quantity: Math.min(100, item.quantity + 1) } : item) : [...current, { ...product, quantity: 1 }];
    });
    setNotice(`${product.name} added to cart.`);
  }
  function changeCartQuantity(productId, quantity) {
    if (quantity < 1) { setCart(current => current.filter(item => item._id !== productId)); return; }
    setCart(current => current.map(item => item._id === productId ? { ...item, quantity: Math.min(100, quantity) } : item));
  }
  async function placeOrder(e) {
    e.preventDefault();
    if (!cart.length || placingOrder) return;
    setPlacingOrder(true); setNotice('');
    try {
      const order = await request('/orders', {
        method: 'POST',
        body: JSON.stringify({
          items: cart.map(item => ({ productId: item._id, quantity: item.quantity })),
          shippingAddress: checkoutForm
        })
      });
      setCart([]);
      setCheckoutForm({ recipient: '', phone: '', addressLine: '', city: '', state: '', postalCode: '', country: 'India' });
      setNotice(`Order ${order.orderNumber} placed successfully.`);
      setSelectedOrder(null);
      setTab('orders');
      await loadOrders();
    } catch (error) { setNotice(error.message); }
    finally { setPlacingOrder(false); }
  }
  async function loadTickets() { try { setTickets(await request(user?.role === 'admin' ? '/admin/tickets' : '/tickets')); } catch (e) { setNotice(e.message); } }
  async function loadAdminDashboard() { try { setAdminStats(await request('/admin/dashboard')); } catch (e) { setNotice(e.message); } }
  async function loadAdminCustomers() {
    try { setAdminCustomers(await request(`/admin/customers?q=${encodeURIComponent(customerSearch)}`)); }
    catch (e) { setNotice(e.message); }
  }
  async function saveProduct(e) {
    e.preventDefault();
    if (productSaving) return;
    setProductSaving(true);
    try {
      const payload = { ...productForm, price: Number(productForm.price) };
      if (editingProduct) await request(`/admin/products/${editingProduct}`, { method: 'PATCH', body: JSON.stringify(payload) });
      else await request('/admin/products', { method: 'POST', body: JSON.stringify(payload) });
      setNotice(editingProduct ? 'Product updated successfully.' : 'Product added successfully.');
      setProductForm({ name: '', brand: '', category: '', price: '', description: '' });
      setEditingProduct('');
      setProducts(await request('/products'));
    } catch (e) { setNotice(e.message); }
    finally { setProductSaving(false); }
  }
  function startProductEdit(product) {
    setEditingProduct(product._id);
    setProductForm({ name: product.name || '', brand: product.brand || '', category: product.category || '', price: String(product.price ?? ''), description: product.description || '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  async function deleteProduct(id) {
    if (!window.confirm('Delete this product? Products linked to existing orders cannot be deleted.')) return;
    try {
      await request(`/admin/products/${id}`, { method: 'DELETE' });
      setProducts(current => current.filter(product => product._id !== id));
      setNotice('Product deleted successfully.');
    } catch (e) { setNotice(e.message); }
  }
  async function sendTicketReply(ticketId) {
    const text = (ticketReply[ticketId] || '').trim();
    if (!text || ticketReplySaving) return;
    setTicketReplySaving(ticketId);
    try {
      await request(`${user?.role === 'admin' ? '/admin/tickets' : '/tickets'}/${ticketId}/messages`, { method: 'POST', body: JSON.stringify({ message: text }) });
      setTicketReply(current => ({ ...current, [ticketId]: '' }));
      await loadTickets();
      setNotice('Reply sent successfully.');
    } catch (e) { setNotice(e.message); }
    finally { setTicketReplySaving(''); }
  }
  useEffect(() => { if (token && tab === 'tickets') loadTickets(); }, [token, tab]);
  useEffect(() => { if (token && user?.role === 'admin' && tab === 'admin-dashboard') loadAdminDashboard(); }, [token, tab, user?.role]);
  useEffect(() => { if (token && user?.role === 'admin' && tab === 'admin-customers') loadAdminCustomers(); }, [token, tab, user?.role, customerSearch]);
  async function loadAdminOrders() {
    setAdminOrdersLoading(true);
    try { setAdminOrders(await request('/admin/orders')); setNotice(''); }
    catch (e) { setNotice(e.message); }
    finally { setAdminOrdersLoading(false); }
  }
  useEffect(() => { if (token && user?.role === 'admin' && tab === 'admin-orders') loadAdminOrders(); }, [token, tab, user?.role]);
  function startOrderEdit(order) {
    setEditingOrder(order._id);
    setOrderUpdate({ status: order.status || 'pending', description: '', location: '', trackingNumber: order.trackingNumber || '', carrier: order.carrier || '', estimatedDelivery: order.estimatedDelivery ? new Date(order.estimatedDelivery).toISOString().slice(0, 10) : '' });
  }
  async function saveOrderUpdate(e) {
    e.preventDefault();
    if (!editingOrder) return;
    setSavingOrder(true);
    try {
      await request(`/admin/orders/${editingOrder}/status`, { method: 'PATCH', body: JSON.stringify({ ...orderUpdate, estimatedDelivery: orderUpdate.estimatedDelivery || null }) });
      setNotice('Order updated successfully.');
      setEditingOrder(null);
      await loadAdminOrders();
    } catch (e) { setNotice(e.message); }
    finally { setSavingOrder(false); }
  }
  async function loadOrders() {
    setOrdersLoading(true);
    try { setOrders(await request('/orders')); setNotice(''); }
    catch (e) { setNotice(e.message); }
    finally { setOrdersLoading(false); }
  }
  useEffect(() => {
    if (token && tab === 'orders') { setSelectedOrder(null); loadOrders(); }
  }, [token, tab]);
  async function openOrder(orderNumber) {
    try {
      const order = await request(`/orders/${encodeURIComponent(orderNumber)}`);
      setSelectedOrder(order);
    } catch (e) { setNotice(e.message); }
  }
  function statusLabel(status = '') { return status.replaceAll('_', ' '); }
  function money(value) { return Number(value || 0).toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }); }
  async function createTicket(e) {
    e.preventDefault();
    if (ticketSaving) return;
    setTicketSaving(true);
    try {
      await request('/tickets', { method: 'POST', body: JSON.stringify(ticketForm) });
      setTicketForm({ subject: '', description: '', priority: 'medium' });
      setNotice('Ticket created successfully.');
      loadTickets();
    } catch (e) { setNotice(e.message); }
    finally { setTicketSaving(false); }
  }
  async function updateTicket(id, updates) {
    try {
      await request(`/admin/tickets/${id}`, { method: 'PATCH', body: JSON.stringify(updates) });
      await loadTickets();
      setNotice('Ticket updated successfully.');
    } catch (e) { setNotice(e.message); }
  }
  return <div className="app"><header><div className="brand"><span className="brand-icon">✦</span><div><b>AssistAI</b><small>Customer Support</small></div></div><div className="header-right">{user ? <><span className="welcome">Hi, {user.name}</span><button className="outline" type="button" onClick={logout}>Sign out</button></> : <span className="tag">AI support demo</span>}</div></header>
    {!token ? <main className="auth-wrap"><section className="hero"><span className="eyebrow">SMARTER CUSTOMER CARE</span><h1>Support that<br/><em>understands you.</em></h1><p>Find products, get helpful answers, and connect with support — all in one place.</p><div className="hero-points"><span>✓ Product assistance</span><span>✓ Support tickets</span><span>✓ Saved conversations</span></div></section><form className="auth-card" onSubmit={authenticate}><div className="card-top"><span className="mini-icon">✦</span><h2>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2><p>{mode === 'login' ? 'Sign in to continue to your assistant.' : 'Join to start getting customer support.'}</p></div>{mode === 'register' && <label>Full name<input required value={form.name} onChange={e => setForm({...form,name:e.target.value})} placeholder="Your name"/></label>}<label>Email address<input type="email" required value={form.email} onChange={e => setForm({...form,email:e.target.value})} placeholder="you@example.com"/></label><label>Password<input type="password" minLength="8" required value={form.password} onChange={e => setForm({...form,password:e.target.value})} placeholder="At least 8 characters"/></label><button className="primary full" disabled={authLoading}>{authLoading ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'} <span>→</span></button><p className="switch">{mode === 'login' ? 'New here?' : 'Already have an account?'} <button type="button" className="link" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'Create account' : 'Sign in'}</button></p>{notice && <p className="notice" role="status" aria-live="polite">{notice}</p>}</form></main> : <main className="dashboard"><aside className="sidebar"><div className="side-label">WORKSPACE</div>{user?.role === 'admin' && <button className={tab==='admin-dashboard'?'nav active':'nav'} onClick={()=>setTab('admin-dashboard')}>▦ <span>Overview</span></button>}<button className={tab==='chat'?'nav active':'nav'} onClick={()=>setTab('chat')}>◉ <span>AI Assistant</span></button><button className={tab==='products'?'nav active':'nav'} onClick={()=>setTab('products')}>▦ <span>Products</span></button>{user?.role !== 'admin' && <button className={tab==='orders'?'nav active':'nav'} onClick={()=>setTab('orders')}>▣ <span>My Orders</span></button>}{user?.role === 'admin' && <><button className={tab==='admin-orders'?'nav active':'nav'} onClick={()=>setTab('admin-orders')}>▣ <span>Manage Orders</span></button><button className={tab==='admin-products'?'nav active':'nav'} onClick={()=>{setTab('admin-products');setEditingProduct('');setProductForm({name:'',brand:'',category:'',price:'',description:''})}}>◈ <span>Manage Products</span></button><button className={tab==='admin-customers'?'nav active':'nav'} onClick={()=>setTab('admin-customers')}>♙ <span>Customers</span></button></>}<button className={tab==='tickets'?'nav active':'nav'} onClick={()=>setTab('tickets')}>▤ <span>Support tickets</span></button><div className="side-bottom"><div className="avatar">{user?.name?.[0]?.toUpperCase()}</div><div><b>{user?.name}</b><small>{user?.role || 'customer'}</small></div></div></aside><section className="content"><div className="page-heading"><div><span className="eyebrow">CUSTOMER SUPPORT</span><h1>{tab==='chat'?'AI Assistant':tab==='products'?'Product catalogue':tab==='orders'?'My Orders':tab==='admin-orders'?'Manage Orders':tab==='admin-dashboard'?'Admin overview':tab==='admin-products'?'Manage products':tab==='admin-customers'?'Customers':'Support tickets'}</h1><p>{tab==='chat'?'Ask a question and get help right away.':tab==='products'?'Explore products available in our catalogue.':tab==='orders'?'View your purchases and follow their delivery progress.':tab==='admin-orders'?'Review customer orders and update delivery progress.':tab==='admin-dashboard'?'Monitor customers, products, orders and support activity.':tab==='admin-products'?'Add, edit or remove catalogue products.':tab==='admin-customers'?'View registered customer accounts.':'Create a request or review your support history.'}</p></div><span className="online"><i/> Assistant online</span></div>{notice && <div className="notice" role="status" aria-live="polite">{notice}</div>}
      {tab==='chat' && <div className="chat-card"><div className="chat-head"><div className="bot-avatar">✦</div><div><b>AssistAI Assistant</b><small><i/> Here to help you</small></div><span className="secure">● Secure session</span></div><div className="chat-messages">{messages.map((m,i)=><div key={i} className={`message-row ${m.role}`}><div className="bubble">{m.content}</div></div>)}{busy&&<div className="message-row assistant"><div className="bubble typing">Thinking…</div></div>}</div><form className="chat-compose" onSubmit={sendMessage}><input aria-label="Message to AssistAI" value={message} onChange={e=>setMessage(e.target.value)} placeholder="Ask about products, recommendations, or support…"/><button className="send" type="submit" aria-label="Send message" disabled={busy||!message.trim()}>↑</button></form><div className="chat-foot">AssistAI can make mistakes. Verify important information.</div></div>}
      {tab==='products' && <div className="shop-layout">
        <div className="product-grid">{productsLoading ? <p className="muted loading-state" role="status">Loading products…</p> : products.length === 0 ? <div className="empty-state"><h3>No products available</h3><p>Products could not be displayed. Refresh the page or check with the administrator.</p></div> : products.map(p=><article className="product" key={p._id}><div className="product-art">▧</div><span className="category">{p.category}</span><h3>{p.name}</h3><p>{p.description}</p><div className="product-bottom"><b>{money(p.price)}</b><button className="small-outline" onClick={()=>{setTab('chat');setMessage(`Tell me about ${p.name}`)}}>Ask assistant ↗</button></div><button className="primary add-cart" onClick={()=>addToCart(p)}>Add to cart</button></article>)}</div>
        <section className="cart-checkout"><div className="orders-toolbar"><div><h2>Your cart</h2><p className="muted">Prices are confirmed by the server when you place your order.</p></div><span className="cart-count">{cart.reduce((sum,item)=>sum+item.quantity,0)} item(s)</span></div>
          {!cart.length ? <p className="muted">Your cart is empty. Add a product to begin checkout.</p> : <>
            <div className="cart-lines">{cart.map(item=><div className="cart-line" key={item._id}><div><b>{item.name}</b><small>{money(item.price)} each</small></div><div className="cart-controls"><button type="button" className="qty-btn" onClick={()=>changeCartQuantity(item._id,item.quantity-1)} aria-label={`Remove one ${item.name}`}>−</button><span>{item.quantity}</span><button type="button" className="qty-btn" onClick={()=>changeCartQuantity(item._id,item.quantity+1)} aria-label={`Add one ${item.name}`}>+</button></div><strong>{money(item.price*item.quantity)}</strong></div>)}</div>
            <div className="cart-total"><span>Subtotal</span><b>{money(cart.reduce((sum,item)=>sum+item.price*item.quantity,0))}</b></div><div className="cart-total"><span>Shipping</span><b>{money(50)}</b></div><div className="cart-total cart-grand"><span>Total</span><b>{money(cart.reduce((sum,item)=>sum+item.price*item.quantity,0)+50)}</b></div>
            <form className="checkout-form" onSubmit={placeOrder}><h3>Delivery address</h3><div className="checkout-fields">
              <label>Recipient name<input required maxLength="100" value={checkoutForm.recipient} onChange={e=>setCheckoutForm({...checkoutForm,recipient:e.target.value})}/></label>
              <label>Phone<input type="tel" required minLength="7" maxLength="25" pattern="[0-9+() -]{7,25}" title="Enter a valid phone number (7–25 characters)." value={checkoutForm.phone} onChange={e=>setCheckoutForm({...checkoutForm,phone:e.target.value})}/></label>
              <label className="checkout-wide">Address<input required maxLength="250" value={checkoutForm.addressLine} onChange={e=>setCheckoutForm({...checkoutForm,addressLine:e.target.value})}/></label>
              <label>City<input required maxLength="80" value={checkoutForm.city} onChange={e=>setCheckoutForm({...checkoutForm,city:e.target.value})}/></label>
              <label>State<input required maxLength="80" value={checkoutForm.state} onChange={e=>setCheckoutForm({...checkoutForm,state:e.target.value})}/></label>
              <label>PIN / Postal code<input required maxLength="20" value={checkoutForm.postalCode} onChange={e=>setCheckoutForm({...checkoutForm,postalCode:e.target.value})}/></label>
              <label>Country<input required maxLength="80" value={checkoutForm.country} onChange={e=>setCheckoutForm({...checkoutForm,country:e.target.value})}/></label>
            </div><button className="primary" disabled={placingOrder}>{placingOrder ? 'Placing order…' : 'Place order · ' + money(cart.reduce((sum,item)=>sum+item.price*item.quantity,0)+50)}</button><p className="checkout-note">Demo checkout: no payment is collected. The order is saved with payment status pending.</p></form>
          </>}
        </section>
      </div>}
      {tab==='orders' && <div className="orders-area">
        {selectedOrder ? <div className="order-detail">
          <button className="small-outline back-orders" onClick={() => setSelectedOrder(null)}>← Back to My Orders</button>
          <div className="order-detail-head"><div><span className="category">ORDER DETAILS</span><h2>{selectedOrder.orderNumber}</h2><p className="muted">Placed {new Date(selectedOrder.createdAt).toLocaleString()}</p></div><span className={`order-status ${selectedOrder.status}`}>{statusLabel(selectedOrder.status)}</span></div>
          <div className="order-detail-grid"><section className="order-panel"><h3>Items</h3>{selectedOrder.items?.map((item, index) => <div className="order-item" key={`${item.productId}-${index}`}><div><b>{item.name}</b><small>Quantity: {item.quantity}</small></div><strong>{money(item.unitPrice * item.quantity)}</strong></div>)}<div className="order-total-line"><span>Subtotal</span><b>{money(selectedOrder.subtotal)}</b></div><div className="order-total-line"><span>Shipping</span><b>{money(selectedOrder.shippingFee)}</b></div><div className="order-total-line grand"><span>Total</span><b>{money(selectedOrder.total)}</b></div></section>
          <section className="order-panel"><h3>Delivery information</h3><p>{selectedOrder.shippingAddress?.recipient || selectedOrder.shippingAddress?.name || 'Customer'}</p><p>{selectedOrder.shippingAddress?.addressLine || selectedOrder.shippingAddress?.addressLine1 || ''}</p><p>{[selectedOrder.shippingAddress?.city, selectedOrder.shippingAddress?.state, selectedOrder.shippingAddress?.postalCode].filter(Boolean).join(', ')}</p><p>{selectedOrder.shippingAddress?.country || 'India'}</p>{selectedOrder.trackingNumber && <p><b>Tracking number:</b> {selectedOrder.trackingNumber}</p>}{selectedOrder.carrier && <p><b>Carrier:</b> {selectedOrder.carrier}</p>}{selectedOrder.estimatedDelivery && <p><b>Estimated delivery:</b> {new Date(selectedOrder.estimatedDelivery).toLocaleDateString()}</p>}</section></div>
          <section className="order-panel tracking-panel"><h3>Tracking timeline</h3>{selectedOrder.trackingEvents?.length ? <div className="tracking-list">{[...selectedOrder.trackingEvents].reverse().map((event, index) => <div className="tracking-event" key={`${event.eventAt}-${index}`}><span className="tracking-dot"/><div><b>{statusLabel(event.status)}</b><p>{event.description}</p>{event.location && <small>{event.location} · </small>}<small>{new Date(event.eventAt).toLocaleString()}</small></div></div>)}</div> : <p className="muted">No tracking updates yet.</p>}</section>
        </div> : <>
          <div className="orders-toolbar"><h2>Your purchases</h2><button className="small-outline" onClick={loadOrders}>↻ Refresh</button></div>
          {ordersLoading ? <p className="muted">Loading your orders…</p> : orders.length === 0 ? <div className="empty-orders"><div>▣</div><h3>No orders yet</h3><p>Your purchases will appear here after an order is created.</p><button className="primary" onClick={() => setTab('products')}>Browse products</button></div> : <div className="orders-list">{orders.map(order => <article className="order-card" key={order._id}><div className="order-card-top"><div><small>ORDER NUMBER</small><b>{order.orderNumber}</b><span>Placed {new Date(order.createdAt).toLocaleDateString()}</span></div><span className={`order-status ${order.status}`}>{statusLabel(order.status)}</span></div><div className="order-card-middle"><div>{order.items?.map(item => <p key={item.productId}>{item.name} <span>× {item.quantity}</span></p>)}</div><strong>{money(order.total)}</strong></div><div className="order-card-bottom"><span>{order.items?.length || 0} item type(s)</span><button className="small-outline" onClick={() => openOrder(order.orderNumber)}>View tracking →</button></div></article>)}</div>}
        </>}
      </div>}
      {tab==='admin-dashboard' && user?.role === 'admin' && <div className="admin-dashboard">
        <div className="orders-toolbar"><div><h2>Business overview</h2><p className="muted">A quick summary of activity in Assist AI.</p></div><button className="small-outline" onClick={loadAdminDashboard}>↻ Refresh</button></div>
        {!adminStats ? <p className="muted">Loading dashboard…</p> : <>
          <div className="admin-stat-grid">
            <article className="admin-stat"><span>Customers</span><strong>{adminStats.counts?.customers ?? 0}</strong></article>
            <article className="admin-stat"><span>Products</span><strong>{adminStats.counts?.products ?? 0}</strong></article>
            <article className="admin-stat"><span>Total orders</span><strong>{adminStats.counts?.orders ?? 0}</strong></article>
            <article className="admin-stat"><span>Open tickets</span><strong>{adminStats.counts?.openTickets ?? 0}</strong></article>
          </div>
          <p className="admin-value-note">Order value (excluding cancelled orders): <b>{money(adminStats.orderValueTotal)}</b>. This is demo order value, not collected revenue.</p>
          <div className="admin-recent-grid">
            <section className="ticket-list"><h3>Recent orders</h3>{adminStats.recentOrders?.length ? adminStats.recentOrders.map(order=><div className="admin-recent-row" key={order._id}><b>{order.orderNumber}</b><span>{order.userId?.name || 'Customer'} · {money(order.total)}</span><small>{statusLabel(order.status)}</small></div>) : <p className="muted">No orders yet.</p>}</section>
            <section className="ticket-list"><h3>Recent support tickets</h3>{adminStats.recentTickets?.length ? adminStats.recentTickets.map(ticket=><div className="admin-recent-row" key={ticket._id}><b>{ticket.subject}</b><span>{ticket.userId?.name || 'Customer'}</span><small>{statusLabel(ticket.status)} · {ticket.priority} priority</small></div>) : <p className="muted">No tickets yet.</p>}</section>
          </div>
        </>}
      </div>}
      {tab==='admin-products' && user?.role === 'admin' && <div className="admin-products-area">
        <form className="product-admin-form" onSubmit={saveProduct}>
          <h3>{editingProduct ? 'Edit product' : 'Add a product'}</h3>
          <div className="admin-product-fields">
            <label>Product name<input required minLength="2" maxLength="120" value={productForm.name} onChange={e=>setProductForm({...productForm,name:e.target.value})}/></label>
            <label>Brand<input maxLength="80" value={productForm.brand} onChange={e=>setProductForm({...productForm,brand:e.target.value})}/></label>
            <label>Category<input required maxLength="80" value={productForm.category} onChange={e=>setProductForm({...productForm,category:e.target.value})}/></label>
            <label>Price (₹)<input required type="number" min="0" max="100000000" step="0.01" value={productForm.price} onChange={e=>setProductForm({...productForm,price:e.target.value})}/></label>
            <label className="admin-product-wide">Description<textarea maxLength="2000" rows="3" value={productForm.description} onChange={e=>setProductForm({...productForm,description:e.target.value})}/></label>
          </div>
          <div className="order-update-actions"><button className="primary" disabled={productSaving}>{productSaving ? 'Saving…' : editingProduct ? 'Save changes' : 'Add product'}</button>{editingProduct && <button type="button" className="small-outline" onClick={()=>{setEditingProduct('');setProductForm({name:'',brand:'',category:'',price:'',description:''})}}>Cancel edit</button>}</div>
        </form>
        <div className="orders-toolbar"><h2>Product catalogue ({products.length})</h2><button className="small-outline" onClick={()=>request('/products').then(setProducts).catch(e=>setNotice(e.message))}>↻ Refresh</button></div>
        <div className="admin-product-list">{products.map(product=><article className="admin-product-card" key={product._id}><div><span className="category">{product.category}</span><h3>{product.name}</h3><p>{product.brand || 'No brand'} · {money(product.price)}</p><small>{product.description}</small></div><div className="ticket-actions"><button onClick={()=>startProductEdit(product)}>Edit</button><button onClick={()=>deleteProduct(product._id)}>Delete</button></div></article>)}</div>
      </div>}
      {tab==='admin-customers' && user?.role === 'admin' && <div className="admin-customers-area">
        <div className="orders-toolbar"><div><h2>Registered customers</h2><p className="muted">Customer accounts are shown without password or credential data.</p></div><button className="small-outline" onClick={loadAdminCustomers}>↻ Refresh</button></div>
        <input className="order-search" value={customerSearch} onChange={e=>setCustomerSearch(e.target.value)} placeholder="Search customer name or email…"/>
        {adminCustomers.length ? <div className="admin-customer-list">{adminCustomers.map(customer=><article className="admin-customer-card" key={customer._id}><div className="avatar">{customer.name?.[0]?.toUpperCase() || 'C'}</div><div><b>{customer.name}</b><p>{customer.email}</p><small>Joined {new Date(customer.createdAt).toLocaleDateString()}</small></div><span className={`status ${customer.isActive === false ? 'resolved' : 'in_progress'}`}>{customer.isActive === false ? 'inactive' : 'active'}</span></article>)}</div> : <p className="muted">No customers found.</p>}
      </div>}
      {tab==='admin-orders' && user?.role === 'admin' && <div className="admin-orders-area">
        <div className="orders-toolbar"><div><h2>Customer orders</h2><p className="muted">Review purchases and keep customers updated.</p></div><button className="small-outline" onClick={loadAdminOrders}>↻ Refresh</button></div>
        <input className="order-search" value={orderSearch} onChange={e=>setOrderSearch(e.target.value)} placeholder="Search by order number, customer name or email…" />
        {adminOrdersLoading ? <p className="muted">Loading orders…</p> : (() => {
          const filtered = adminOrders.filter(o => `${o.orderNumber} ${o.userId?.name || ''} ${o.userId?.email || ''}`.toLowerCase().includes(orderSearch.toLowerCase()));
          return filtered.length === 0 ? <div className="empty-orders"><div>▣</div><h3>No matching orders</h3><p>Try another search or refresh the order list.</p></div> : <div className="admin-order-list">{filtered.map(order => <article className="admin-order-card" key={order._id}>
            <div className="admin-order-top"><div><small>ORDER NUMBER</small><h3>{order.orderNumber}</h3><p>{order.userId?.name || 'Customer'} · {order.userId?.email || 'No email'}</p><small>Placed {new Date(order.createdAt).toLocaleString()}</small></div><span className={`order-status ${order.status}`}>{statusLabel(order.status)}</span></div>
            <div className="admin-order-items">{order.items?.map((item, i)=><div key={`${item.productId}-${i}`}><span>{item.name} × {item.quantity}</span><b>{money(item.unitPrice * item.quantity)}</b></div>)}</div>
            <div className="admin-order-summary"><span>{order.carrier ? `${order.carrier}${order.trackingNumber ? ` · ${order.trackingNumber}` : ''}` : 'Tracking details not added'}</span><strong>{money(order.total)}</strong></div>
            {editingOrder === order._id ? <form className="order-update-form" onSubmit={saveOrderUpdate}>
              <h4>Update order and tracking</h4>
              <label>Order status<select value={orderUpdate.status} onChange={e=>setOrderUpdate({...orderUpdate,status:e.target.value})}><option value="pending">Pending</option><option value="confirmed">Confirmed</option><option value="processing">Processing</option><option value="shipped">Shipped</option><option value="out_for_delivery">Out for delivery</option><option value="delivered">Delivered</option><option value="cancelled">Cancelled</option></select></label>
              <label>Tracking number<input value={orderUpdate.trackingNumber} onChange={e=>setOrderUpdate({...orderUpdate,trackingNumber:e.target.value})} placeholder="e.g. TRK123456789" /></label>
              <label>Delivery carrier<input value={orderUpdate.carrier} onChange={e=>setOrderUpdate({...orderUpdate,carrier:e.target.value})} placeholder="e.g. Demo Express" /></label>
              <label>Estimated delivery<input type="date" value={orderUpdate.estimatedDelivery} onChange={e=>setOrderUpdate({...orderUpdate,estimatedDelivery:e.target.value})} /></label>
              <label>Tracking update<input required value={orderUpdate.description} onChange={e=>setOrderUpdate({...orderUpdate,description:e.target.value})} placeholder="Describe the latest order update" /></label>
              <label>Current location<input value={orderUpdate.location} onChange={e=>setOrderUpdate({...orderUpdate,location:e.target.value})} placeholder="e.g. Saharanpur Dispatch Centre" /></label>
              <div className="order-update-actions"><button className="primary" disabled={savingOrder}>{savingOrder ? 'Saving…' : 'Save update'}</button><button type="button" className="small-outline" onClick={()=>setEditingOrder(null)}>Cancel</button></div>
            </form> : <div className="admin-order-actions"><button className="small-outline" onClick={()=>startOrderEdit(order)} disabled={['delivered','cancelled'].includes(order.status)}>Update status & tracking →</button><span>{order.trackingEvents?.length || 0} tracking event(s)</span></div>}
          </article>)}</div>;
        })()}
      </div>}
      {tab==='tickets' && <div className={user?.role==='admin'?'ticket-layout admin-ticket-layout':'ticket-layout'}>
        {user?.role !== 'admin' && <form className="ticket-form" onSubmit={createTicket}><h3>Create a support ticket</h3><label>Subject<input required maxLength="120" value={ticketForm.subject} onChange={e=>setTicketForm({...ticketForm,subject:e.target.value})} placeholder="What do you need help with?"/></label><label>Description<textarea required maxLength="3000" rows="4" value={ticketForm.description} onChange={e=>setTicketForm({...ticketForm,description:e.target.value})} placeholder="Explain your issue…"/></label><label>Priority<select value={ticketForm.priority} onChange={e=>setTicketForm({...ticketForm,priority:e.target.value})}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label><button className="primary" disabled={ticketSaving}>{ticketSaving ? 'Submitting…' : 'Submit ticket →'}</button></form>}
        <div className="ticket-list"><h3>{user?.role==='admin'?'All support tickets':'Your tickets'}</h3>{tickets.length===0?<p className="muted">No tickets yet.</p>:tickets.map(t=><article className="ticket ticket-expanded" key={t._id}>
          <div className="ticket-title-row"><div><b>{t.subject}</b><small>{user?.role==='admin' ? `${t.userId?.name || 'Customer'} · ${t.userId?.email || ''}` : `Ticket created ${new Date(t.createdAt).toLocaleString()}`}</small></div><span className={`status ${t.status}`}>{t.status.replace('_',' ')}</span></div>
          <p>{t.description}</p><div className="ticket-meta"><span className={`priority ${t.priority}`}>{t.priority} priority</span><small>Last updated {new Date(t.updatedAt || t.createdAt).toLocaleString()}</small></div>
          <div className="ticket-thread">{(t.messages?.length ? t.messages : [{senderRole:'customer',senderName:'Customer',message:t.description,createdAt:t.createdAt}]).map((msg,index)=><div className={`ticket-message ${msg.senderRole==='admin'?'staff':''}`} key={msg._id || index}><b>{msg.senderRole==='admin'?'Support team':msg.senderName || 'Customer'}</b><p>{msg.message}</p><small>{new Date(msg.createdAt).toLocaleString()}</small></div>)}</div>
          {user?.role==='admin' && <div className="ticket-admin-controls"><label>Status<select value={t.status} onChange={e=>updateTicket(t._id,{status:e.target.value})}><option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option></select></label><label>Priority<select value={t.priority} onChange={e=>updateTicket(t._id,{priority:e.target.value})}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label></div>}
          <form className="ticket-reply-form" onSubmit={e=>{e.preventDefault();sendTicketReply(t._id)}}><textarea rows="2" maxLength="3000" value={ticketReply[t._id] || ''} onChange={e=>setTicketReply(current=>({...current,[t._id]:e.target.value}))} placeholder={user?.role==='admin'?'Reply to this customer…':'Add a message to your ticket…'}/><button className="small-outline" disabled={ticketReplySaving===t._id || !(ticketReply[t._id] || '').trim()}>{ticketReplySaving===t._id?'Sending…':'Send reply'}</button></form>
        </article>)}</div>
      </div>}
</section></main>}</div>
}

createRoot(document.getElementById('root')).render(<App/>);
