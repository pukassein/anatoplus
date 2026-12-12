import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../services/api';
import { Expense, PaymentRequest } from '../types';
import {
  AlertCircle, ArrowDownRight, ArrowUpRight, DollarSign, Edit2, Loader2,
  PieChart as PieChartIcon, Plus, ReceiptText, RefreshCw, Trash2,
  TrendingDown, TrendingUp, User, Users, Wallet, X
} from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';

type PlanSummary = {
  name: string;
  revenue: number;
  paidStudents: number;
  payments: number;
  scholarships: number;
  averageTicket: number;
};

const PLAN_COLORS = ['#F59E0B', '#3B82F6', '#8B5CF6', '#10B981', '#F97316', '#64748B'];
const formatMoney = (amount: number) => `Gs. ${Math.round(amount).toLocaleString('es-PY')}`;
const paymentAmount = (payment: PaymentRequest) =>
  payment.finalPrice !== undefined ? payment.finalPrice : (payment.planPrice || 0);

const AdminFinances: React.FC = () => {
  const [payments, setPayments] = useState<PaymentRequest[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [admin1Name, setAdmin1Name] = useState('Ricardo');
  const [admin2Name, setAdmin2Name] = useState('Hussein');
  const [admin1Percent, setAdmin1Percent] = useState(70);
  const [expenseForm, setExpenseForm] = useState({
    description: '', amount: '', paidBy: 'Ricardo', category: 'Infraestructura',
    date: new Date().toISOString().split('T')[0], type: 'expense'
  });
  const [editingPayment, setEditingPayment] = useState<PaymentRequest | null>(null);
  const [editForm, setEditForm] = useState({ finalPrice: '', notes: '' });

  const fetchData = async (showFullLoader = false) => {
    if (showFullLoader) setIsLoading(true);
    else setIsRefreshing(true);
    try {
      const [paymentsData, expensesData] = await Promise.all([api.getPaymentRequests(), api.getExpenses()]);
      setPayments(paymentsData.filter(payment => payment.status === 'approved'));
      setExpenses(expensesData);
    } catch (error) {
      console.error(error);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => { fetchData(true); }, []);

  const studentRevenue = payments.reduce((sum, payment) => sum + paymentAmount(payment), 0);
  const manualIncome = expenses.filter(expense => expense.type === 'income').reduce((sum, expense) => sum + expense.amount, 0);
  const totalRevenue = studentRevenue + manualIncome;
  const operationalExpenseItems = expenses.filter(expense => expense.type === 'expense' || !expense.type);
  const operationalExpenses = operationalExpenseItems.reduce((sum, expense) => sum + expense.amount, 0);
  const netProfit = totalRevenue - operationalExpenses;
  const margin = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;
  const paidPayments = payments.filter(payment => paymentAmount(payment) > 0);
  const paidStudentCount = new Set(paidPayments.map(payment => payment.userId)).size;
  const scholarshipCount = payments.filter(payment => paymentAmount(payment) === 0).length;
  const averageTicket = paidPayments.length > 0 ? studentRevenue / paidPayments.length : 0;

  const planSummaries = useMemo<PlanSummary[]>(() => {
    const grouped = new Map<string, { revenue: number; payingUsers: Set<string>; payments: number; scholarships: number }>();
    payments.forEach(payment => {
      const name = payment.planName || 'Plan sin identificar';
      const amount = paymentAmount(payment);
      const current = grouped.get(name) || { revenue: 0, payingUsers: new Set<string>(), payments: 0, scholarships: 0 };
      current.payments += 1;
      current.revenue += amount;
      if (amount > 0) current.payingUsers.add(payment.userId);
      else current.scholarships += 1;
      grouped.set(name, current);
    });
    return Array.from(grouped.entries()).map(([name, summary]) => ({
      name,
      revenue: summary.revenue,
      paidStudents: summary.payingUsers.size,
      payments: summary.payments,
      scholarships: summary.scholarships,
      averageTicket: summary.payments - summary.scholarships > 0
        ? summary.revenue / (summary.payments - summary.scholarships) : 0
    })).sort((a, b) => b.revenue - a.revenue);
  }, [payments]);

  const revenueSources = [
    ...planSummaries.filter(plan => plan.revenue > 0).map((plan, index) => ({
      name: plan.name, value: plan.revenue, color: PLAN_COLORS[index % PLAN_COLORS.length]
    })),
    ...(manualIncome > 0 ? [{ name: 'Ingresos extra', value: manualIncome, color: '#0F766E' }] : [])
  ];

  const admin1ShareTotal = Math.round(netProfit * (admin1Percent / 100));
  const admin2ShareTotal = netProfit - admin1ShareTotal;
  const admin1Withdrawals = expenses.filter(expense => expense.type === 'withdrawal' && expense.paidBy === admin1Name).reduce((sum, expense) => sum + expense.amount, 0);
  const admin2Withdrawals = expenses.filter(expense => expense.type === 'withdrawal' && expense.paidBy === admin2Name).reduce((sum, expense) => sum + expense.amount, 0);
  const admin1Pending = admin1ShareTotal - admin1Withdrawals;
  const admin2Pending = admin2ShareTotal - admin2Withdrawals;

  const handleAddMovement = async (event: React.FormEvent) => {
    event.preventDefault();
    const amount = parseInt(expenseForm.amount, 10);
    if (!amount || amount <= 0) return alert('Monto inválido');
    try {
      await api.createExpense({
        description: expenseForm.description, amount, paidBy: expenseForm.paidBy,
        category: expenseForm.category, date: expenseForm.date, type: expenseForm.type as Expense['type']
      });
      setExpenseForm(current => ({ ...current, description: '', amount: '' }));
      fetchData();
    } catch { alert('Error guardando movimiento'); }
  };

  const handleDeleteExpense = async (id: string) => {
    if (!confirm('¿Eliminar este registro?')) return;
    try { await api.deleteExpense(id); fetchData(); }
    catch { alert('Error eliminando'); }
  };

  const handleEditPayment = (payment: PaymentRequest) => {
    setEditingPayment(payment);
    setEditForm({ finalPrice: paymentAmount(payment).toString(), notes: payment.notes || '' });
  };

  const handleSavePaymentEdit = async () => {
    if (!editingPayment) return;
    const price = parseInt(editForm.finalPrice, 10);
    if (isNaN(price) || price < 0) return alert('Precio inválido');
    try {
      await api.updatePaymentDetails(editingPayment.id, price, editForm.notes);
      setEditingPayment(null);
      fetchData();
    } catch { alert('Error actualizando pago'); }
  };

  if (isLoading) {
    return <div className="min-h-[420px] flex flex-col items-center justify-center gap-3 text-gray-500">
      <Loader2 className="animate-spin text-amber-500" size={32} />
      <p className="text-sm font-medium">Preparando el resumen financiero...</p>
    </div>;
  }

  return (
    <div className="space-y-7 animate-fade-in pb-20">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-amber-600 mb-2"><span className="w-7 h-px bg-amber-500" /> Panorama financiero</div>
          <h2 className="text-2xl font-bold text-gray-900">Finanzas</h2>
          <p className="text-gray-500 text-sm mt-1">Entendé de dónde viene el dinero y cómo se distribuye.</p>
        </div>
        <button onClick={() => fetchData()} disabled={isRefreshing} className="self-start sm:self-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-gray-200 bg-white text-sm font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-60">
          <RefreshCw size={16} className={isRefreshing ? 'animate-spin' : ''} /> Actualizar datos
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <MetricCard label="Ingresos totales" value={formatMoney(totalRevenue)} detail={`${studentRevenue > 0 ? Math.round((studentRevenue / totalRevenue) * 100) : 0}% viene de planes`} icon={TrendingUp} tone="green" />
        <MetricCard label="Estudiantes que pagaron" value={paidStudentCount.toLocaleString('es-PY')} detail={`${payments.length} pagos aprobados · ${scholarshipCount} sin costo`} icon={Users} tone="blue" />
        <MetricCard label="Ticket promedio" value={formatMoney(averageTicket)} detail="Por pago de estudiante" icon={ReceiptText} tone="amber" />
        <MetricCard label="Utilidad neta" value={formatMoney(netProfit)} detail={`${margin.toLocaleString('es-PY', { maximumFractionDigits: 1 })}% de margen · ${formatMoney(operationalExpenses)} en gastos`} icon={netProfit >= 0 ? ArrowUpRight : ArrowDownRight} tone={netProfit >= 0 ? 'purple' : 'red'} />
      </div>

      <section className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,0.75fr)] gap-6">
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="px-5 sm:px-6 py-5 border-b border-gray-100 flex items-start justify-between gap-3">
            <div><h3 className="font-bold text-gray-900">Rendimiento por plan</h3><p className="text-sm text-gray-500 mt-1">Estudiantes únicos con pagos mayores a cero.</p></div>
            <span className="shrink-0 text-xs font-semibold text-gray-500 bg-gray-100 px-2.5 py-1.5 rounded-full">Histórico</span>
          </div>
          {planSummaries.length > 0 ? <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="bg-gray-50/80 text-xs uppercase tracking-wide text-gray-500"><tr><th className="text-left font-semibold px-6 py-3">Plan</th><th className="text-center font-semibold px-4 py-3">Pagaron</th><th className="text-center font-semibold px-4 py-3">Pagos</th><th className="text-right font-semibold px-4 py-3">Ticket prom.</th><th className="text-right font-semibold px-6 py-3">Ingresos</th></tr></thead>
              <tbody className="divide-y divide-gray-100">
                {planSummaries.map((plan, index) => {
                  const revenueShare = studentRevenue > 0 ? (plan.revenue / studentRevenue) * 100 : 0;
                  return <tr key={plan.name} className="hover:bg-gray-50/70">
                    <td className="px-6 py-4"><div className="flex items-center gap-3"><span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: PLAN_COLORS[index % PLAN_COLORS.length] }} /><div className="min-w-0 flex-1"><div className="font-semibold text-gray-900 truncate">{plan.name}</div><div className="mt-2 h-1.5 rounded-full bg-gray-100 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${Math.max(revenueShare, plan.revenue > 0 ? 2 : 0)}%`, backgroundColor: PLAN_COLORS[index % PLAN_COLORS.length] }} /></div></div></div></td>
                    <td className="px-4 py-4 text-center"><span className="inline-flex items-center justify-center min-w-8 h-8 px-2 rounded-lg bg-blue-50 text-blue-700 font-bold">{plan.paidStudents}</span></td>
                    <td className="px-4 py-4 text-center text-gray-600">{plan.payments}{plan.scholarships > 0 && <div className="text-xs text-amber-600 mt-0.5">{plan.scholarships} sin costo</div>}</td>
                    <td className="px-4 py-4 text-right text-gray-600 font-medium">{formatMoney(plan.averageTicket)}</td>
                    <td className="px-6 py-4 text-right"><div className="font-bold text-gray-900">{formatMoney(plan.revenue)}</div><div className="text-xs text-gray-500 mt-0.5">{revenueShare.toLocaleString('es-PY', { maximumFractionDigits: 1 })}% de planes</div></td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div> : <EmptyState text="Todavía no hay pagos aprobados para comparar planes." />}
        </div>

        <div className="bg-slate-900 rounded-2xl shadow-sm p-6 text-white overflow-hidden relative">
          <div className="absolute -right-14 -top-14 w-40 h-40 rounded-full bg-amber-400/10" />
          <div className="relative"><p className="text-xs uppercase tracking-[0.16em] font-bold text-amber-400">Origen del dinero</p><h3 className="text-lg font-bold mt-2">Distribución de ingresos</h3><p className="text-sm text-slate-400 mt-1">Planes e ingresos cargados manualmente.</p></div>
          {revenueSources.length > 0 ? <>
            <div className="h-52 relative">
              <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={revenueSources} dataKey="value" nameKey="name" innerRadius={58} outerRadius={82} paddingAngle={3} stroke="none">{revenueSources.map(source => <Cell key={source.name} fill={source.color} />)}</Pie><Tooltip formatter={(value: number) => formatMoney(value)} contentStyle={{ borderRadius: 12, border: 'none', color: '#111827' }} /></PieChart></ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none"><span className="text-xs text-slate-400">Total</span><span className="text-lg font-extrabold mt-0.5">{formatMoney(totalRevenue)}</span></div>
            </div>
            <div className="space-y-3">{revenueSources.map(source => <div key={source.name} className="flex items-center justify-between gap-4 text-sm"><div className="flex items-center gap-2 min-w-0"><span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: source.color }} /><span className="text-slate-300 truncate">{source.name}</span></div><div className="text-right shrink-0"><span className="font-semibold">{totalRevenue > 0 ? Math.round((source.value / totalRevenue) * 100) : 0}%</span><span className="text-slate-500 ml-2">{formatMoney(source.value)}</span></div></div>)}</div>
          </> : <div className="h-64 flex items-center justify-center text-center text-sm text-slate-400">Sin ingresos registrados.</div>}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6">
          <SectionTitle icon={PieChartIcon} tone="amber" title="Reparto entre socios" subtitle="Sobre la utilidad neta histórica." />
          <div className="flex justify-between mb-2 text-sm font-semibold text-gray-600"><span>{admin1Name} ({admin1Percent}%)</span><span>{admin2Name} ({100 - admin1Percent}%)</span></div>
          <input type="range" min="0" max="100" step="5" value={admin1Percent} onChange={event => setAdmin1Percent(parseInt(event.target.value, 10))} className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-amber-500 mb-7" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <PartnerCard name={admin1Name} onNameChange={setAdmin1Name} share={admin1ShareTotal} withdrawn={admin1Withdrawals} pending={admin1Pending} tone="blue" />
            <PartnerCard name={admin2Name} onNameChange={setAdmin2Name} share={admin2ShareTotal} withdrawn={admin2Withdrawals} pending={admin2Pending} tone="purple" />
          </div>
          <div className="mt-4 p-3 bg-amber-50 rounded-lg border border-amber-100 text-xs text-amber-800 flex gap-2 items-start"><AlertCircle size={16} className="shrink-0 mt-0.5" /><p>El saldo muestra lo que cada socio aún puede retirar después de descontar sus retiros registrados.</p></div>
        </section>

        <section className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6">
          <SectionTitle icon={DollarSign} tone="gray" title="Registrar movimiento" subtitle="Gastos, retiros e ingresos fuera de planes." />
          <form onSubmit={handleAddMovement} className="space-y-4">
            <div className="grid grid-cols-3 gap-1.5 bg-gray-100 p-1 rounded-xl">
              {[{ value: 'expense', label: 'Gasto', active: 'text-red-600' }, { value: 'withdrawal', label: 'Retiro', active: 'text-purple-600' }, { value: 'income', label: 'Ingreso', active: 'text-green-600' }].map(option => <button key={option.value} type="button" onClick={() => setExpenseForm(current => ({ ...current, type: option.value }))} className={`py-2 rounded-lg text-sm font-bold transition-all ${expenseForm.type === option.value ? `bg-white shadow-sm ${option.active}` : 'text-gray-500 hover:text-gray-700'}`}>{option.label}</button>)}
            </div>
            <Field label="Descripción"><input required className="form-control" placeholder={expenseForm.type === 'expense' ? 'Ej. Pago del servidor' : expenseForm.type === 'withdrawal' ? 'Ej. Retiro de utilidades' : 'Ej. Cobro externo'} value={expenseForm.description} onChange={event => setExpenseForm(current => ({ ...current, description: event.target.value }))} /></Field>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Monto (Gs.)"><input required min="1" type="number" className="form-control" value={expenseForm.amount} onChange={event => setExpenseForm(current => ({ ...current, amount: event.target.value }))} /></Field>
              <Field label={expenseForm.type === 'expense' ? 'Pagado por' : expenseForm.type === 'withdrawal' ? 'Beneficiario' : 'Recibido en'}><select className="form-control bg-white" value={expenseForm.paidBy} onChange={event => setExpenseForm(current => ({ ...current, paidBy: event.target.value }))}><option value={admin1Name}>{admin1Name}</option><option value={admin2Name}>{admin2Name}</option><option value="Caja">Caja chica</option></select></Field>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Categoría"><select className="form-control bg-white" value={expenseForm.category} onChange={event => setExpenseForm(current => ({ ...current, category: event.target.value }))}><option>Infraestructura</option><option>Marketing</option><option>Desarrollo</option><option>Retiro de Utilidades</option><option>Cobro Externo</option><option>Otros</option></select></Field>
              <Field label="Fecha"><input type="date" className="form-control" value={expenseForm.date} onChange={event => setExpenseForm(current => ({ ...current, date: event.target.value }))} /></Field>
            </div>
            <button type="submit" className={`w-full py-2.5 text-white font-bold rounded-lg shadow-sm flex items-center justify-center gap-2 ${expenseForm.type === 'expense' ? 'bg-red-500 hover:bg-red-600' : expenseForm.type === 'withdrawal' ? 'bg-purple-600 hover:bg-purple-700' : 'bg-green-600 hover:bg-green-700'}`}><Plus size={18} /> Registrar {expenseForm.type === 'expense' ? 'gasto' : expenseForm.type === 'withdrawal' ? 'retiro' : 'ingreso'}</button>
          </form>
        </section>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
          <TableTitle icon={User} title="Detalle de ingresos" subtitle="Pagos individuales e ingresos extra." total={formatMoney(totalRevenue)} totalClass="text-green-700" />
          <div className="max-h-96 overflow-auto custom-scrollbar"><table className="w-full min-w-[560px] text-sm text-left"><thead className="text-xs text-gray-500 bg-gray-50 uppercase sticky top-0 z-10"><tr><th className="px-5 py-3">Origen</th><th className="px-4 py-3">Concepto</th><th className="px-4 py-3 text-right">Monto</th><th className="px-3 py-3" /></tr></thead><tbody className="divide-y divide-gray-100">
            {payments.map(payment => { const amount = paymentAmount(payment); return <tr key={payment.id} className="hover:bg-gray-50 group"><td className="px-5 py-3"><div className="font-medium text-gray-900 truncate max-w-[170px]">{payment.userName || 'Estudiante'}</div>{payment.notes && <div className="text-xs text-amber-600 font-semibold">{payment.notes}</div>}</td><td className="px-4 py-3 text-gray-500">{payment.planName || 'Plan sin identificar'}</td><td className={`px-4 py-3 text-right font-bold ${amount === 0 ? 'text-gray-400' : 'text-green-600'}`}>{formatMoney(amount)}</td><td className="px-3 py-3 text-right"><button onClick={() => handleEditPayment(payment)} className="p-1.5 rounded-md text-gray-400 hover:text-amber-600 hover:bg-amber-50" title="Editar pago"><Edit2 size={15} /></button></td></tr>; })}
            {expenses.filter(expense => expense.type === 'income').map(expense => <tr key={expense.id} className="bg-green-50/40 hover:bg-green-50"><td className="px-5 py-3 font-medium text-gray-900">Ingreso extra</td><td className="px-4 py-3 text-gray-600">{expense.description}<div className="text-xs text-gray-400">{expense.category}</div></td><td className="px-4 py-3 text-right font-bold text-green-700">{formatMoney(expense.amount)}</td><td className="px-3 py-3 text-right"><button onClick={() => handleDeleteExpense(expense.id)} className="p-1.5 text-gray-400 hover:text-red-500"><Trash2 size={15} /></button></td></tr>)}
            {payments.length === 0 && manualIncome === 0 && <tr><td colSpan={4}><EmptyState text="Sin ingresos registrados." /></td></tr>}
          </tbody></table></div>
        </section>

        <section className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
          <TableTitle icon={Wallet} title="Gastos y retiros" subtitle="Los retiros no reducen la utilidad." total={formatMoney(operationalExpenses)} totalClass="text-red-600" />
          <div className="max-h-96 overflow-auto custom-scrollbar"><table className="w-full min-w-[560px] text-sm text-left"><thead className="text-xs text-gray-500 bg-gray-50 uppercase sticky top-0 z-10"><tr><th className="px-5 py-3">Concepto</th><th className="px-4 py-3">Responsable</th><th className="px-4 py-3 text-right">Monto</th><th className="px-3 py-3" /></tr></thead><tbody className="divide-y divide-gray-100">
            {expenses.filter(expense => expense.type !== 'income').map(expense => <tr key={expense.id} className={`hover:bg-gray-50 ${expense.type === 'withdrawal' ? 'bg-purple-50/40' : ''}`}><td className="px-5 py-3"><div className="font-medium text-gray-900">{expense.description}</div><div className="text-xs text-gray-500"><span className={expense.type === 'withdrawal' ? 'text-purple-600 font-bold' : ''}>{expense.type === 'withdrawal' ? 'RETIRO' : expense.category}</span> · {new Date(`${expense.date}T00:00:00`).toLocaleDateString('es-PY')}</div></td><td className="px-4 py-3 text-gray-500">{expense.paidBy}</td><td className={`px-4 py-3 text-right font-bold ${expense.type === 'withdrawal' ? 'text-purple-600' : 'text-red-500'}`}>{formatMoney(expense.amount)}</td><td className="px-3 py-3 text-right"><button onClick={() => handleDeleteExpense(expense.id)} className="p-1.5 text-gray-400 hover:text-red-500"><Trash2 size={15} /></button></td></tr>)}
            {expenses.filter(expense => expense.type !== 'income').length === 0 && <tr><td colSpan={4}><EmptyState text="Sin gastos ni retiros registrados." /></td></tr>}
          </tbody></table></div>
        </section>
      </div>

      {editingPayment && <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in"><div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden"><div className="p-4 border-b border-gray-100 flex justify-between items-center bg-gray-50"><h3 className="font-bold text-gray-900">Ajustar pago</h3><button onClick={() => setEditingPayment(null)} className="p-1 rounded-md hover:bg-gray-200"><X size={20} className="text-gray-500" /></button></div><div className="p-6 space-y-4"><div><p className="text-xs text-gray-500 mb-1">Estudiante</p><p className="font-bold text-gray-900">{editingPayment.userName}</p><p className="text-xs text-gray-500">{editingPayment.planName}</p></div><Field label="Monto real cobrado (Gs.)"><input type="number" min="0" className="form-control font-bold text-lg text-green-700" value={editForm.finalPrice} onChange={event => setEditForm(current => ({ ...current, finalPrice: event.target.value }))} /><p className="text-xs text-gray-400 mt-1">Usá 0 para una beca o convenio sin costo.</p></Field><Field label="Nota / convenio"><input className="form-control" placeholder="Ej. Beca Aval Cursillo" value={editForm.notes} onChange={event => setEditForm(current => ({ ...current, notes: event.target.value }))} /></Field><button onClick={handleSavePaymentEdit} className="w-full py-2.5 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-lg shadow-sm">Guardar cambios</button></div></div></div>}

      <style>{`.form-control{width:100%;border:1px solid #d1d5db;border-radius:.5rem;padding:.625rem .75rem;font-size:.875rem;outline:none;transition:.15s}.form-control:focus{border-color:#f59e0b;box-shadow:0 0 0 3px rgba(245,158,11,.12)}`}</style>
    </div>
  );
};

const MetricCard = ({ label, value, detail, icon: Icon, tone }: { label: string; value: string; detail: string; icon: React.ElementType; tone: 'green' | 'blue' | 'amber' | 'purple' | 'red' }) => {
  const tones = { green: 'bg-emerald-50 text-emerald-600', blue: 'bg-blue-50 text-blue-600', amber: 'bg-amber-50 text-amber-600', purple: 'bg-purple-50 text-purple-600', red: 'bg-red-50 text-red-600' };
  return <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm"><div className="flex items-start justify-between gap-3"><div className={`w-10 h-10 rounded-xl flex items-center justify-center ${tones[tone]}`}><Icon size={20} /></div><span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Histórico</span></div><p className="text-sm font-medium text-gray-500 mt-4">{label}</p><p className="text-2xl font-extrabold text-gray-900 mt-1 tracking-tight">{value}</p><p className="text-xs text-gray-500 mt-2 leading-relaxed">{detail}</p></div>;
};

const PartnerCard = ({ name, onNameChange, share, withdrawn, pending, tone }: { name: string; onNameChange: (name: string) => void; share: number; withdrawn: number; pending: number; tone: 'blue' | 'purple' }) => {
  const colors = tone === 'blue' ? 'bg-blue-50 border-blue-100 text-blue-900' : 'bg-purple-50 border-purple-100 text-purple-900';
  return <div className={`p-4 rounded-xl border ${colors}`}><input className="bg-transparent font-bold text-sm mb-3 w-full outline-none border-b border-transparent focus:border-current pb-1" value={name} onChange={event => onNameChange(event.target.value)} /><div className="space-y-2 text-sm"><div className="flex justify-between gap-2 opacity-70"><span>Corresponde</span><span className="font-bold">{formatMoney(share)}</span></div><div className="flex justify-between gap-2 text-red-500"><span>Retirado</span><span className="font-bold">− {formatMoney(withdrawn)}</span></div><div className="flex justify-between gap-2 pt-2 border-t border-current/10"><span className="font-bold">Por retirar</span><span className={`font-extrabold ${pending < 0 ? 'text-red-600' : ''}`}>{formatMoney(pending)}</span></div></div></div>;
};

const SectionTitle = ({ icon: Icon, tone, title, subtitle }: { icon: React.ElementType; tone: 'amber' | 'gray'; title: string; subtitle: string }) => <div className="flex items-center gap-3 mb-6 border-b border-gray-100 pb-4"><div className={`w-10 h-10 rounded-xl flex items-center justify-center ${tone === 'amber' ? 'bg-amber-50 text-amber-600' : 'bg-gray-100 text-gray-600'}`}><Icon size={20} /></div><div><h3 className="font-bold text-gray-900">{title}</h3><p className="text-xs text-gray-500">{subtitle}</p></div></div>;

const TableTitle = ({ icon: Icon, title, subtitle, total, totalClass }: { icon: React.ElementType; title: string; subtitle: string; total: string; totalClass: string }) => <div className="p-5 border-b border-gray-100 flex justify-between items-center gap-4"><div><h3 className="font-bold text-gray-900 flex items-center gap-2"><Icon size={18} className="text-gray-500" /> {title}</h3><p className="text-xs text-gray-500 mt-1">{subtitle}</p></div><span className={`text-sm font-bold shrink-0 ${totalClass}`}>{total}</span></div>;

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <label className="block"><span className="block text-xs font-bold text-gray-500 uppercase tracking-wide mb-1.5">{label}</span>{children}</label>;

const EmptyState = ({ text }: { text: string }) => <div className="py-12 px-6 text-center"><div className="w-11 h-11 rounded-full bg-gray-100 flex items-center justify-center mx-auto mb-3"><TrendingDown size={19} className="text-gray-400" /></div><p className="text-sm text-gray-500">{text}</p></div>;

export default AdminFinances;
