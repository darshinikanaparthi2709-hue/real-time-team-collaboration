import http from 'http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import { Server as SocketIOServer } from 'socket.io';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';

dotenv.config();
const PORT = Number(process.env.PORT || 5009);
const SECRET = process.env.JWT_ACCESS_SECRET || 'dev-syncdesk-secret';
const CORS_ORIGIN = (process.env.CORS_ORIGIN || 'http://localhost:5181').split(',');
const prisma = new PrismaClient();

export const app = express();
export const server = http.createServer(app);
export const io = new SocketIOServer(server, { cors: { origin: CORS_ORIGIN, credentials: true } });

app.use(helmet());
app.use(cors({ origin: CORS_ORIGIN, credentials: true }));
app.use(express.json());

const auth = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) { res.status(401).json({ success: false, message: 'Unauthorized' }); return; }
  try { (req as any).user = jwt.verify(h.slice(7), SECRET); next(); }
  catch { res.status(401).json({ success: false, message: 'Invalid token' }); }
};

io.on('connection', (socket) => {
  socket.on('workspace:join', (workspaceId: string) => {
    if (typeof workspaceId === 'string') socket.join(`ws:${workspaceId}`);
  });
  socket.on('message:send', async (payload: { workspaceId: string; senderId: string; content: string; senderName?: string }) => {
    if (!payload?.workspaceId || !payload?.content?.trim()) return;
    try {
      const saved = await prisma.message.create({
        data: { workspaceId: payload.workspaceId, senderId: payload.senderId, content: payload.content.trim() },
        include: { sender: { select: { fullName: true } } },
      });
      io.to(`ws:${payload.workspaceId}`).emit('message:new', saved);
    } catch {
      io.to(`ws:${payload.workspaceId}`).emit('message:new', { ...payload, id: Date.now().toString(), createdAt: new Date().toISOString() });
    }
  });
});

app.get('/api/v1/health', async (_req, res) => {
  let db = 'disconnected';
  try { await prisma.$queryRaw`SELECT 1`; db = 'connected'; } catch {}
  res.json({ success: true, service: 'syncdesk-backend', status: 'ok', database: db, realtime: 'socket.io' });
});

app.post('/api/v1/auth/register', async (req, res) => {
  const d = z.object({ email: z.string().email(), password: z.string().min(8), fullName: z.string().min(2) }).parse(req.body);
  const exists = await prisma.user.findUnique({ where: { email: d.email } });
  if (exists) { res.status(409).json({ success: false, message: 'Email exists' }); return; }
  const u = await prisma.user.create({ data: { email: d.email, passwordHash: await bcrypt.hash(d.password, 10), fullName: d.fullName } });
  res.status(201).json({ success: true, data: { token: jwt.sign({ sub: u.id, email: u.email, name: u.fullName }, SECRET, { expiresIn: '24h' }), user: { id: u.id, email: u.email, fullName: u.fullName } } });
});

app.post('/api/v1/auth/login', async (req, res) => {
  const d = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(req.body);
  const u = await prisma.user.findUnique({ where: { email: d.email } });
  if (!u || !(await bcrypt.compare(d.password, u.passwordHash))) { res.status(401).json({ success: false, message: 'Invalid credentials' }); return; }
  res.json({ success: true, data: { token: jwt.sign({ sub: u.id, email: u.email, name: u.fullName }, SECRET, { expiresIn: '24h' }), user: { id: u.id, email: u.email, fullName: u.fullName } } });
});

app.get('/api/v1/workspaces', auth, async (req, res) => {
  const userId = (req as any).user.sub as string;
  const list = await prisma.workspace.findMany({
    where: { OR: [{ ownerId: userId }, { members: { some: { userId } } }] },
    include: { projects: { include: { tasks: true } }, messages: { orderBy: { createdAt: 'asc' }, take: 40, include: { sender: { select: { fullName: true } } } } },
  });
  res.json({ success: true, data: list });
});

app.post('/api/v1/workspaces', auth, async (req, res) => {
  const { name } = z.object({ name: z.string().min(2) }).parse(req.body);
  const userId = (req as any).user.sub as string;
  const ws = await prisma.workspace.create({ data: { name, ownerId: userId, members: { create: { userId, role: 'OWNER' } } } });
  res.status(201).json({ success: true, data: ws });
});

app.post('/api/v1/projects', auth, async (req, res) => {
  const d = z.object({ workspaceId: z.string().uuid(), name: z.string().min(2), description: z.string().optional() }).parse(req.body);
  res.status(201).json({ success: true, data: await prisma.project.create({ data: d }) });
});

app.post('/api/v1/tasks', auth, async (req, res) => {
  const d = z.object({ projectId: z.string().uuid(), title: z.string().min(2), priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('MEDIUM') }).parse(req.body);
  const task = await prisma.task.create({ data: d });
  io.emit('task:created', task);
  res.status(201).json({ success: true, data: task });
});

app.patch('/api/v1/tasks/:id', auth, async (req, res) => {
  const d = z.object({ status: z.enum(['TODO', 'IN_PROGRESS', 'DONE']) }).parse(req.body);
  const task = await prisma.task.update({ where: { id: String(req.params.id) }, data: d });
  io.emit('task:updated', task);
  res.json({ success: true, data: task });
});

if (process.env.NODE_ENV !== 'test') server.listen(PORT, () => console.log(`SyncDesk API + Socket.io on :${PORT}`));
