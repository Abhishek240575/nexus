import { api } from './api.client';
export const otpService = {
  config: () => api.get('/api/otp/config').then((r) => r.data.data as { phoneRequired: boolean }),
  send: (email: string, phone?: string) => api.post('/api/otp/send', { email, phone }).then((r) => r.data),
  verify: (p: { email: string; phone?: string; emailCode: string; phoneCode?: string }) =>
    api.post('/api/otp/verify', p).then((r) => r.data.data.verificationToken as string),
};
