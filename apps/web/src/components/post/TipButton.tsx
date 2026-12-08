import { useState } from 'react';
import { Gift, Loader2, X } from 'lucide-react';
import { api } from '@/services/api.client';
import { useAuthStore } from '@/stores/auth.store';

declare global { interface Window { Razorpay: any; } }

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) { resolve(true); return; }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload  = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

const PRESET_AMOUNTS = [10, 50, 100, 500];

export default function TipButton({ toHandle, postId }: { toHandle: string; postId?: string }) {
  const { user } = useAuthStore();
  const [open,    setOpen]    = useState(false);
  const [amount,  setAmount]  = useState(50);
  const [custom,  setCustom]  = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [done,    setDone]    = useState(false);
  const [error,   setError]   = useState('');

  if (!user || user.handle === toHandle) return null;

  const finalAmount = custom ? parseInt(custom) || 0 : amount;

  const handleTip = async () => {
    if (finalAmount < 1) { setError('Please enter a valid amount'); return; }
    setSending(true);
    setError('');
    try {
      const loaded = await loadRazorpayScript();
      if (!loaded) { setError('Could not load payment gateway.'); setSending(false); return; }

      const orderRes = await api.post('/api/monetization/tips/order', {
        to_handle:  toHandle,
        amount_inr: finalAmount,
        post_id:    postId,
      });
      const { order_id, key_id } = orderRes.data.data;

      const rzp = new window.Razorpay({
        key:         key_id || import.meta.env.VITE_RAZORPAY_KEY_ID || 'rzp_test_placeholder',
        order_id,
        amount:      finalAmount * 100,
        currency:    'INR',
        name:        'Deemona',
        description: `Tip to @${toHandle}`,
        theme:       { color: '#1d9bf0' },
        handler: async (response: any) => {
          try {
            await api.post('/api/monetization/tips/confirm', {
              order_id:   response.razorpay_order_id,
              payment_id: response.razorpay_payment_id,
              signature:  response.razorpay_signature,
              to_handle:  toHandle,
              amount_inr: finalAmount,
              post_id:    postId,
              message:    message || undefined,
            });
            setDone(true);
          } catch {
            setError('Payment confirmed but could not record tip. Contact support.');
          }
          setSending(false);
        },
        modal: { ondismiss: () => setSending(false) },
        prefill: { email: user.email },
      });
      rzp.open();
    } catch (err: any) {
      setError(err.response?.data?.error || 'Could not process tip. Please try again.');
      setSending(false);
    }
  };

  const handleClose = () => { setOpen(false); setDone(false); setError(''); setCustom(''); setMessage(''); };

  return (
    <>
      <button onClick={e => { e.preventDefault(); e.stopPropagation(); setOpen(true); }}
        title="Send a tip"
        className="p-2 rounded-full text-gray-500 hover:text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-900/20 transition-colors">
        <Gift size={16} />
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
          onClick={handleClose}>
          <div onClick={e => e.stopPropagation()}
            className="bg-white dark:bg-gray-900 rounded-2xl p-6 w-full max-w-sm shadow-2xl">

            {done ? (
              <div className="text-center py-6">
                <div className="w-16 h-16 bg-amber-100 dark:bg-amber-900/30 rounded-full flex items-center justify-center mx-auto mb-3">
                  <Gift size={32} className="text-amber-500" />
                </div>
                <p className="text-xl font-bold text-gray-900 dark:text-white mb-1">Tip Sent!</p>
                <p className="text-gray-500 text-sm mb-4">You sent <span className="font-semibold text-amber-500">&#8377;{finalAmount}</span> to @{toHandle}</p>
                <button onClick={handleClose}
                  className="w-full bg-brand text-white py-2.5 rounded-full text-sm font-semibold hover:bg-brand-dark transition-colors">
                  Done
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between mb-5">
                  <div>
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white">Send a Tip</h3>
                    <p className="text-sm text-gray-500">to @{toHandle}</p>
                  </div>
                  <button onClick={handleClose} className="p-1 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
                    <X size={18} />
                  </button>
                </div>

                {/* Preset amounts */}
                <div className="grid grid-cols-4 gap-2 mb-3">
                  {PRESET_AMOUNTS.map(a => (
                    <button key={a} onClick={() => { setAmount(a); setCustom(''); }}
                      className={`py-2.5 rounded-xl text-sm font-bold transition-colors ${
                        amount === a && !custom
                          ? 'bg-amber-500 text-white'
                          : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-amber-50 dark:hover:bg-amber-900/20'
                      }`}>
                      &#8377;{a}
                    </button>
                  ))}
                </div>

                {/* Custom amount */}
                <div className="relative mb-3">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">&#8377;</span>
                  <input
                    type="number"
                    value={custom}
                    onChange={e => { setCustom(e.target.value); }}
                    placeholder="Custom amount"
                    min={1}
                    className="w-full border border-gray-200 dark:border-gray-700 rounded-xl pl-7 pr-3 py-2.5 text-sm bg-white dark:bg-black text-gray-900 dark:text-white outline-none focus:border-amber-400 transition-colors"
                  />
                </div>

                {/* Message */}
                <textarea
                  value={message}
                  onChange={e => setMessage(e.target.value)}
                  placeholder="Add a message (optional)"
                  maxLength={280}
                  rows={2}
                  className="w-full border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2.5 text-sm bg-white dark:bg-black text-gray-900 dark:text-white outline-none focus:border-amber-400 transition-colors resize-none mb-3"
                />

                {error && (
                  <p className="text-red-500 text-xs mb-3">{error}</p>
                )}

                <button onClick={handleTip} disabled={sending || finalAmount < 1}
                  className="w-full bg-amber-500 text-white py-3 rounded-full text-sm font-bold disabled:opacity-50 hover:bg-amber-600 transition-colors flex items-center justify-center gap-2">
                  {sending
                    ? <><Loader2 size={14} className="animate-spin" /> Processing...</>
                    : `Send &#8377;${finalAmount || '...'} Tip`}
                </button>

                <p className="text-center text-xs text-gray-400 mt-3">
                  Payments processed securely via Razorpay
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
