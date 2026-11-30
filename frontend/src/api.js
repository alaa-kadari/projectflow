const BASE = import.meta.env.VITE_API_BASE || '/api';

async function request(method, url, body) {
  const res = await fetch(BASE + url, {
    method,
    credentials: 'include',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* empty or non-JSON response */
  }
  if (!res.ok) {
    if (res.status === 401 && !url.startsWith('/auth/')) window.dispatchEvent(new Event('pf:unauthorized'));
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.fields = data?.errors || {};
    throw err;
  }
  return data;
}

const qs = (params = {}) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v !== '' && v != null && v !== false && p.set(k, v === true ? '1' : v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const api = {
  // auth
  me: () => request('GET', '/auth/me'),
  login: (b) => request('POST', '/auth/login', b),
  register: (b) => request('POST', '/auth/register', b),
  logout: () => request('POST', '/auth/logout'),
  forgotPassword: (email) => request('POST', '/auth/forgot', { email }),
  resetCheck: (token) => request('GET', `/auth/reset-check?token=${encodeURIComponent(token)}`),
  resetPassword: (token, password) => request('POST', '/auth/reset', { token, password }),
  verifyEmail: (token) => request('POST', '/auth/verify', { token }),
  resendVerification: () => request('POST', '/auth/resend-verification'),
  // workspaces
  workspaces: () => request('GET', '/workspaces'),
  createWorkspace: (name) => request('POST', '/workspaces', { name }),
  renameWorkspace: (id, name) => request('PATCH', `/workspaces/${id}`, { name }),
  members: (w) => request('GET', `/workspaces/${w}/members`),
  addMember: (w, b) => request('POST', `/workspaces/${w}/members`, b),
  setRole: (w, u, role) => request('PATCH', `/workspaces/${w}/members/${u}`, { role }),
  removeMember: (w, u) => request('DELETE', `/workspaces/${w}/members/${u}`),
  // invitations
  invitations: (w) => request('GET', `/workspaces/${w}/invitations`),
  invite: (w, b) => request('POST', `/workspaces/${w}/invitations`, b),
  resendInvite: (w, id) => request('POST', `/workspaces/${w}/invitations/${id}/resend`),
  revokeInvite: (w, id) => request('DELETE', `/workspaces/${w}/invitations/${id}`),
  invitePreview: (token) => request('GET', `/invitations/preview?token=${encodeURIComponent(token)}`),
  acceptInvite: (token) => request('POST', '/invitations/accept', { token }),
  dashboard: (w) => request('GET', `/workspaces/${w}/dashboard`),
  analytics: (w) => request('GET', `/workspaces/${w}/analytics`),
  // projects
  projects: (w, status = 'active') => request('GET', `/workspaces/${w}/projects${qs({ status })}`),
  project: (id) => request('GET', `/projects/${id}`),
  createProject: (w, b) => request('POST', `/workspaces/${w}/projects`, b),
  updateProject: (id, b) => request('PATCH', `/projects/${id}`, b),
  deleteProject: (id) => request('DELETE', `/projects/${id}`),
  // tasks
  projectTasks: (id) => request('GET', `/projects/${id}/tasks`),
  workspaceTasks: (w, params) => request('GET', `/workspaces/${w}/tasks${qs(params)}`),
  createTask: (projectId, b) => request('POST', `/projects/${projectId}/tasks`, b),
  updateTask: (id, b) => request('PATCH', `/tasks/${id}`, b),
  moveTask: (id, status, position) => request('POST', `/tasks/${id}/move`, { status, position }),
  deleteTask: (id) => request('DELETE', `/tasks/${id}`),
  // comments
  comments: (taskId) => request('GET', `/tasks/${taskId}/comments`),
  addComment: (taskId, content) => request('POST', `/tasks/${taskId}/comments`, { content }),
  deleteComment: (id) => request('DELETE', `/comments/${id}`),
  // notifications
  notifications: () => request('GET', '/notifications'),
  readNotifications: () => request('POST', '/notifications/read'),
};
