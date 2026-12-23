import { api } from './api';

interface Order { key: string; orderId: string; amount: number; currency: string }
interface Paid { razorpay_payment_id: string; razorpay_signature: string }
interface Checkout { open(): void }
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => Checkout;
  }
}

const loadCheckout = () =>
  new Promise<void>((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve();
    script.onerror = () => { script.remove(); reject(new Error('The payment window didn’t open. Check your internet connection and try again.')); };
    document.body.append(script);
  });

/** Opens Razorpay test checkout. Resolves true once the server has confirmed the payment, false if closed. */
export async function pay(jobId: string, garageName: string): Promise<boolean> {
  const order = await api<Order>(`/jobs/${jobId}/pay`, { method: 'POST' });
  await loadCheckout();
  const Razorpay = window.Razorpay;
  if (!Razorpay) throw new Error('The payment window didn’t open. Refresh the page and try again.');
  const paid = await new Promise<Paid | null>((resolve) => {
    new Razorpay({
      key: order.key,
      order_id: order.orderId,
      amount: order.amount,
      currency: order.currency,
      name: 'AutoFlow',
      description: garageName,
      theme: { color: '#B23C0A' },
      handler: (response: Paid) => resolve(response),
      modal: { ondismiss: () => resolve(null) },
    }).open();
  });
  if (!paid) return false;
  await api(`/jobs/${jobId}/pay/confirm`, { body: { paymentId: paid.razorpay_payment_id, signature: paid.razorpay_signature } });
  return true;
}
