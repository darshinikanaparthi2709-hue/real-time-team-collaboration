import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { io, Socket } from 'socket.io-client';
import { Users, Send, Plus, LogOut, MessageSquare, CheckSquare } from 'lucide-react';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5009/api/v1';
const WS_URL = API.replace('/api/v1', '');
const api = axios.create({ baseURL: API });
api.interceptors.request.use((c) => { const t = localStorage.getItem('sd_token'); if (t) c.headers.Authorization = `Bearer ${t}`; return c; });

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem('sd_token') || '');
  const [user, setUser] = useState<any>(() => { try { return JSON.parse(localStorage.getItem('sd_user') || 'null'); } catch { return null; } });
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [fullName, setFullName] = useState('');
  const [workspaces, setWorkspaces] = useState<any[]>([]);
  const [wsId, setWsId] = useState('');
  const [messages, setMessages] = useState<any[]>([]);
  const [chatText, setChatText] = useState('');
  const [newWsName, setNewWsName] = useState('');
  const [socket, setSocket] = useState<Socket | null>(null);

  const load = () => api.get('/workspaces').then((r) => {
    const list = r.data.data || [];
    setWorkspaces(list);
    if (!wsId && list[0]) { setWsId(list[0].id); setMessages(list[0].messages || []); }
  }).catch(() => {});

  useEffect(() => { if (token) load(); }, [token]);

  useEffect(() => {
    if (!token) return;
    const s = io(WS_URL);
    setSocket(s);
    s.on('message:new', (msg: any) => setMessages((prev) => [...prev, msg]));
    s.on('task:created', () => load());
    s.on('task:updated', () => load());
    return () => { s.disconnect(); };
  }, [token]);

  useEffect(() => { if (socket && wsId) socket.emit('workspace:join', wsId); }, [socket, wsId]);

  const sendMsg = (e: React.FormEvent) => {
    e.preventDefault();
    if (!socket || !wsId || !chatText.trim()) return;
    socket.emit('message:send', { workspaceId: wsId, senderId: user.id, senderName: user.fullName, content: chatText.trim() });
    setChatText('');
  };

  if (!token) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 dark:bg-slate-950">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center gap-2"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-600 text-white"><Users className="h-5 w-5" /></div><h1 className="text-xl font-extrabold">SyncDesk</h1></div>
          <form onSubmit={async (e) => { e.preventDefault(); const r = await api.post(mode === 'login' ? '/auth/login' : '/auth/register', mode === 'login' ? { email, password } : { email, password, fullName }); localStorage.setItem('sd_token', r.data.data.token); localStorage.setItem('sd_user', JSON.stringify(r.data.data.user)); setToken(r.data.data.token); setUser(r.data.data.user); }} className="space-y-3">
            {mode === 'register' && <input required placeholder="Full Name" className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" value={fullName} onChange={(e) => setFullName(e.target.value)} />}
            <input required type="email" placeholder="Email" className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" value={email} onChange={(e) => setEmail(e.target.value)} />
            <input required type="password" placeholder="Password" className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button className="w-full rounded-xl bg-sky-600 py-2.5 text-sm font-semibold text-white">{mode === 'login' ? 'Sign In' : 'Create Account'}</button>
          </form>
          <button onClick={() => setMode(mode === 'login' ? 'register' : 'login')} className="mt-4 w-full text-xs text-sky-600 hover:underline">{mode === 'login' ? 'Create account' : 'Sign in instead'}</button>
        </div>
      </div>
    );
  }

  const activeWs = workspaces.find((w) => w.id === wsId);

  return (
    <div className="flex h-screen bg-slate-50 dark:bg-slate-950">
      <aside className="flex w-64 flex-col border-r border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between"><span className="flex items-center gap-2 font-extrabold"><Users className="h-5 w-5 text-sky-600" />SyncDesk</span><button onClick={() => { localStorage.removeItem('sd_token'); setToken(''); }}><LogOut className="h-4 w-4 text-slate-400" /></button></div>
        <form onSubmit={async (e) => { e.preventDefault(); if (!newWsName.trim()) return; await api.post('/workspaces', { name: newWsName }); setNewWsName(''); load(); }} className="mb-4 flex gap-1">
          <input value={newWsName} onChange={(e) => setNewWsName(e.target.value)} placeholder="New workspace" className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
          <button className="rounded-lg bg-sky-600 p-1.5 text-white"><Plus className="h-4 w-4" /></button>
        </form>
        <div className="flex-1 space-y-1">
          {workspaces.map((w) => (
            <button key={w.id} onClick={() => { setWsId(w.id); setMessages(w.messages || []); }} className={`w-full rounded-xl px-3 py-2 text-left text-sm font-medium ${wsId === w.id ? 'bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
              {w.name}
            </button>
          ))}
        </div>
      </aside>
      <main className="grid flex-1 gap-4 p-6 lg:grid-cols-2">
        <section className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 flex items-center gap-2 font-bold"><CheckSquare className="h-4 w-4 text-sky-600" />Projects & Tasks ({activeWs?.name || 'Select workspace'})</h2>
          <div className="space-y-3">
            {(activeWs?.projects || []).map((p: any) => (
              <div key={p.id} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                <p className="font-bold text-sm">{p.name}</p>
                {(p.tasks || []).map((t: any) => <div key={t.id} className="mt-1.5 flex justify-between text-xs"><span>{t.title}</span><span className="font-semibold text-sky-600">{t.status}</span></div>)}
              </div>
            ))}
          </div>
        </section>
        <section className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 flex items-center gap-2 font-bold"><MessageSquare className="h-4 w-4 text-sky-600" />Live Team Chat (Socket.io)</h2>
          <div className="flex-1 space-y-2 overflow-y-auto rounded-xl bg-slate-50 p-3 dark:bg-slate-950">
            {messages.map((m, i) => (
              <div key={m.id || i} className="rounded-lg bg-white px-3 py-2 text-xs shadow-sm dark:bg-slate-900">
                <b className="text-sky-600">{m.sender?.fullName || m.senderName || 'Member'}:</b> {m.content}
              </div>
            ))}
          </div>
          <form onSubmit={sendMsg} className="mt-3 flex gap-2">
            <input value={chatText} onChange={(e) => setChatText(e.target.value)} placeholder="Type a real-time message..." className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
            <button className="inline-flex items-center gap-1 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white"><Send className="h-4 w-4" /></button>
          </form>
        </section>
      </main>
    </div>
  );
}
