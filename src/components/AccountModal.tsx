import React, { useEffect, useState } from 'react';
import { LogOut, Package, Palette, X } from 'lucide-react';
import type { Order, SavedCustomDesign, UserProfile } from '../types';
import { apiRequest, setAuthToken } from '../lib/api';
import { formatCop, ORDER_STATUS_LABELS } from '../lib/format';
import { useStoreTexts } from '../lib/storeTexts';

interface AccountModalProps {
  open: boolean;
  user: UserProfile | null;
  onClose: () => void;
  onAuthChange: (user: UserProfile | null) => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  open,
  user,
  onClose,
  onAuthChange,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const { tx, tAttr } = useStoreTexts();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [orders, setOrders] = useState<Order[]>([]);
  const [savedDesigns, setSavedDesigns] = useState<SavedCustomDesign[]>([]);
  const [tab, setTab] = useState<'orders' | 'designs'>('orders');

  useEffect(() => {
    if (!open || !user || user.role !== 'customer') return;
    apiRequest<{ orders: Order[] }>('/api/orders/mine')
      .then((res) => setOrders(res.orders || []))
      .catch(() => {});
    apiRequest<{ customDesigns: SavedCustomDesign[] }>('/api/custom-designs/mine')
      .then((res) => setSavedDesigns(res.customDesigns || []))
      .catch(() => {});
  }, [open, user]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        mode === 'login' ? { email, password } : { name, email, phone, city, password };
      const res = await apiRequest<{ token: string; user: UserProfile }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAuthToken(res.token);
      onAuthChange(res.user);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error de autenticación.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore network error
    }
    setAuthToken(null);
    onAuthChange(null);
    setOrders([]);
    setSavedDesigns([]);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-0 md:p-6">
      <div className="fixed inset-0 bg-[#1A1A1A]/55 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-2xl h-full md:h-auto md:max-h-[88vh] bg-[#F6E8D4] border border-[#D8C1A3] overflow-y-auto">
        <div className="px-6 py-5 border-b border-[#D8C1A3] flex items-center justify-between">
          <div>
            <p {...tAttr('account.eyebrow')} className="text-[11px] tracking-[0.14em] uppercase text-[#4F4438]">
              {tx('account.eyebrow', 'Área de clientes')}
            </p>
            <h2 className="font-serif text-2xl text-[#1A1A1A]">
              {user ? `Hola, ${user.name}` : mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta YES'}
            </h2>
          </div>
          <button type="button" onClick={onClose} className="p-2 text-[#1A1A1A] hover:bg-[#E5D2B7] cursor-pointer">
            <X className="w-5 h-5" strokeWidth={1.6} />
          </button>
        </div>

        <div className="p-6 md:p-8">
          {!user ? (
            <>
              <div className="flex border-b border-[#D8C1A3] mb-6">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className={`flex-1 pb-3 text-[12px] tracking-[0.12em] uppercase border-b-2 transition-colors cursor-pointer ${
                    mode === 'login' ? 'border-[#0B4D5C] text-[#1A1A1A]' : 'border-transparent text-[#4F4438]'
                  }`}
                >
                  Ingresar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                  }}
                  className={`flex-1 pb-3 text-[12px] tracking-[0.12em] uppercase border-b-2 transition-colors cursor-pointer ${
                    mode === 'register' ? 'border-[#0B4D5C] text-[#1A1A1A]' : 'border-transparent text-[#4F4438]'
                  }`}
                >
                  Registrarme
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'register' && (
                  <>
                    <input
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Nombre completo"
                      className="w-full bg-[#EFE0C9] border border-[#D8C1A3] px-4 py-3 text-[13px]"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <input
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="WhatsApp / Celular"
                        className="bg-[#EFE0C9] border border-[#D8C1A3] px-4 py-3 text-[13px]"
                      />
                      <input
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="Ciudad"
                        className="bg-[#EFE0C9] border border-[#D8C1A3] px-4 py-3 text-[13px]"
                      />
                    </div>
                  </>
                )}
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Correo electrónico"
                  className="w-full bg-[#EFE0C9] border border-[#D8C1A3] px-4 py-3 text-[13px]"
                />
                <input
                  required
                  type="password"
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Contraseña (mínimo 8 caracteres)' : 'Contraseña'}
                  className="w-full bg-[#EFE0C9] border border-[#D8C1A3] px-4 py-3 text-[13px]"
                />

                {error && (
                  <p className="text-[12.5px] text-[#C4512E] bg-[#FBF3ED] border border-[#C99B79] p-3">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] tracking-[0.14em] uppercase font-medium hover:bg-[#083A45] disabled:opacity-50 cursor-pointer"
                >
                  {loading ? 'Validando...' : mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}
                </button>
              </form>
            </>
          ) : (
            <div className="space-y-6">
              <div className="flex items-center justify-between p-4 bg-[#EFE0C9] border border-[#D8C1A3]">
                <div className="text-[13px]">
                  <p className="font-medium text-[#1A1A1A]">{user.email}</p>
                  <p className="text-[#4F4438]">{user.city || 'Colombia'} · {user.phone || 'Sin teléfono'}</p>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="px-3.5 py-2 border border-[#D8C1A3] text-[12px] text-[#1A1A1A] hover:border-[#0B4D5C] flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Salir
                </button>
              </div>

              <div className="flex gap-2 border-b border-[#D8C1A3]">
                <button
                  type="button"
                  onClick={() => setTab('orders')}
                  className={`pb-3 px-2 text-[12px] tracking-[0.1em] uppercase border-b-2 flex items-center gap-1.5 cursor-pointer ${
                    tab === 'orders' ? 'border-[#0B4D5C] text-[#1A1A1A]' : 'border-transparent text-[#4F4438]'
                  }`}
                >
                  <Package className="w-3.5 h-3.5" />
                  Mis pedidos ({orders.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab('designs')}
                  className={`pb-3 px-2 text-[12px] tracking-[0.1em] uppercase border-b-2 flex items-center gap-1.5 cursor-pointer ${
                    tab === 'designs' ? 'border-[#0B4D5C] text-[#1A1A1A]' : 'border-transparent text-[#4F4438]'
                  }`}
                >
                  <Palette className="w-3.5 h-3.5" />
                  Diseños guardados ({savedDesigns.length})
                </button>
              </div>

              {tab === 'orders' ? (
                <div className="space-y-3">
                  {orders.length === 0 ? (
                    <p className="text-[13px] text-[#4F4438] py-8 text-center">
                      Aún no has realizado pedidos con esta cuenta.
                    </p>
                  ) : (
                    orders.map((order) => (
                      <div key={order.id} className="p-4 border border-[#D8C1A3] space-y-2 text-[13px]">
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-medium text-[#1A1A1A]">{order.orderNumber}</span>
                          <span className="text-[11px] font-mono text-[#4F4438]">
                            {ORDER_STATUS_LABELS[order.status] || order.status}
                          </span>
                        </div>
                        <p className="text-[#4F4438]">
                          {order.items.length} artículo(s) · {order.paymentMethod.toUpperCase()}
                        </p>
                        <div className="flex justify-between pt-2 border-t border-[#D8C1A3]">
                          <span className="text-[11.5px] text-[#4F4438]">
                            {new Date(order.createdAt).toLocaleDateString('es-CO')}
                          </span>
                          <span className="font-mono text-[#1A1A1A] tabular-nums">
                            {formatCop(order.totalCop)}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {savedDesigns.length === 0 ? (
                    <p className="text-[13px] text-[#4F4438] py-8 text-center">
                      Aún no has guardado diseños desde el estudio de personalización.
                    </p>
                  ) : (
                    savedDesigns.map((d) => (
                      <div key={d.id} className="p-4 border border-[#D8C1A3] flex items-center justify-between text-[13px]">
                        <div>
                          <p className="font-medium text-[#1A1A1A]">{d.title}</p>
                          <p className="text-[12px] text-[#4F4438]">
                            {d.garmentLabel} · {d.colorName} · Talla {d.size} · {d.placement}
                          </p>
                        </div>
                        <span className="text-[11px] font-mono text-[#4F4438]">
                          {new Date(d.savedAt).toLocaleDateString('es-CO')}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
