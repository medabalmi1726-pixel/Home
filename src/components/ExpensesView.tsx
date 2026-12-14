import { useMemo, useState, type FormEvent } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Download, Plus, Trash2 } from 'lucide-react';
import type { ExpenseCategory, FamilyMember, HouseExpense } from '../types';
import {
  buildExpensesCsv,
  computeExpenseSettlements,
  computeMonthlyExpenseSummary,
  EXPENSE_CATEGORIES,
  formatCurrency,
  formatMonthLabel,
  getMonthKey,
  LIMITS,
  shiftMonthKey,
  toIsoDate,
  validateExpenseInput,
} from '../utils/householdLogic';
import { AvatarBadge } from './AvatarBadge';

interface ExpensesViewProps {
  currentUid: string;
  isAdmin: boolean;
  members: FamilyMember[];
  expenses: HouseExpense[];
  onAddExpense: (input: {
    description: string;
    amountCents: number;
    category: ExpenseCategory;
    expenseDate: string;
    monthKey: string;
    paidByUid: string;
    notes: string;
  }) => Promise<void>;
  onDeleteExpense: (expenseId: string) => Promise<void>;
}

export function ExpensesView({
  currentUid,
  isAdmin,
  members,
  expenses,
  onAddExpense,
  onDeleteExpense,
}: ExpensesViewProps) {
  const todayIso = toIsoDate();
  const [selectedMonth, setSelectedMonth] = useState<string>(getMonthKey(todayIso));
  const [categoryFilter, setCategoryFilter] = useState<'All' | ExpenseCategory>('All');

  const [description, setDescription] = useState('');
  const [amountRaw, setAmountRaw] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Groceries');
  const [paidByUid, setPaidByUid] = useState<string>(currentUid || members[0]?.uid || '');
  const [expenseDate, setExpenseDate] = useState<string>(todayIso);
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const summary = useMemo(
    () => computeMonthlyExpenseSummary(expenses, members, selectedMonth),
    [expenses, members, selectedMonth]
  );

  const settlements = useMemo(
    () => computeExpenseSettlements(summary.byMember),
    [summary.byMember]
  );

  const monthExpenses = useMemo(() => {
    return expenses.filter((e) => {
      if (e.monthKey !== selectedMonth) return false;
      if (categoryFilter !== 'All' && e.category !== categoryFilter) return false;
      return true;
    });
  }, [expenses, selectedMonth, categoryFilter]);

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.uid, m])),
    [members]
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const resolvedPayer = paidByUid || currentUid || members[0]?.uid || '';
    const result = validateExpenseInput({
      description,
      amountRaw,
      category,
      expenseDate,
      paidByUid: resolvedPayer,
      notes,
    });
    if (!result.ok) {
      setFormError(result.error);
      return;
    }

    setSubmitting(true);
    try {
      await onAddExpense(result.data);
      setSelectedMonth(result.data.monthKey);
      setDescription('');
      setAmountRaw('');
      setNotes('');
    } finally {
      setSubmitting(false);
    }
  }

  function handleExportCsv() {
    if (monthExpenses.length === 0) return;
    const csv = buildExpensesCsv(monthExpenses);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `hearth-expenses-${selectedMonth}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {/* Month selector & high-level summary strip */}
      <section className="hearth-card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Monthly Household Spend
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Track house purchases and see what each family member has spent this month
            </p>
          </div>

          <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-lg self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftMonthKey(m, -1))}
              aria-label="Previous month"
              className="p-1.5 text-slate-700 hover:bg-white rounded-md transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <span
              className="px-3 text-xs font-medium text-slate-900 whitespace-nowrap font-mono tabular-nums"
              data-testid="expense-month-label"
            >
              {formatMonthLabel(selectedMonth)}
            </span>
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftMonthKey(m, 1))}
              aria-label="Next month"
              className="p-1.5 text-slate-700 hover:bg-white rounded-md transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Total Spent</p>
            <p
              className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-slate-900"
              data-testid="monthly-total-spend"
            >
              {formatCurrency(summary.totalCents)}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Equal Share per Member</p>
            <p className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-slate-900">
              {formatCurrency(summary.fairShareCents)}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Purchases Logged</p>
            <p className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-slate-900">
              {summary.expenseCount}
            </p>
          </div>
        </div>
      </section>

      {/* Who Spent What This Month breakdown + Log Purchase Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Per-member breakdown */}
        <section className="lg:col-span-5 hearth-card overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Who Spent What · {formatMonthLabel(selectedMonth)}
            </h3>
          </div>

          <div className="p-6 space-y-5" data-testid="member-spend-summary">
            {summary.byMember.length === 0 ? (
              <p className="text-sm text-slate-500">No family members listed yet.</p>
            ) : (
              summary.byMember.map((member) => {
                const isAhead = member.shareDeltaCents > 0;
                const isEven = member.shareDeltaCents === 0;
                return (
                  <div key={member.uid} className="space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarBadge
                          name={member.displayName}
                          color={member.avatarColor}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {member.displayName}
                          </p>
                          <p className="text-xs text-slate-500 font-mono tabular-nums">
                            {member.expenseCount}{' '}
                            {member.expenseCount === 1 ? 'purchase' : 'purchases'} ·{' '}
                            {member.percentOfTotal}% of total
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="text-sm font-mono tabular-nums font-semibold text-slate-900">
                          {formatCurrency(member.totalCents)}
                        </p>
                        <p
                          className={`text-xs font-mono tabular-nums ${
                            isEven
                              ? 'text-slate-500'
                              : isAhead
                                ? 'text-emerald-800'
                                : 'text-amber-700'
                          }`}
                        >
                          {isEven
                            ? 'On fair share'
                            : isAhead
                              ? `+${formatCurrency(member.shareDeltaCents)} above avg`
                              : `${formatCurrency(member.shareDeltaCents)} below avg`}
                        </p>
                      </div>
                    </div>

                    <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-800 rounded-full transition-[width] duration-300 ease-out"
                        style={{ width: `${Math.min(100, member.percentOfTotal)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Log House Purchase Form */}
        <section className="lg:col-span-7 hearth-card p-6">
          <h3 className="font-display text-base font-semibold text-slate-900 mb-4">
            Log a House Purchase
          </h3>
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-8">
                <label
                  htmlFor="expense-description"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Purchase description
                </label>
                <input
                  id="expense-description"
                  type="text"
                  value={description}
                  maxLength={LIMITS.EXPENSE_DESC_MAX}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Weekly vegetable & grocery run, Water filter pack"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-800"
                />
              </div>

              <div className="sm:col-span-4">
                <label
                  htmlFor="expense-amount"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Amount (INR ₹)
                </label>
                <input
                  id="expense-amount"
                  type="text"
                  inputMode="decimal"
                  value={amountRaw}
                  onChange={(e) => setAmountRaw(e.target.value)}
                  placeholder="450.00"
                  className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-800"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="expense-paidby"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Paid by
                </label>
                <select
                  id="expense-paidby"
                  value={paidByUid}
                  onChange={(e) => setPaidByUid(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-800"
                >
                  {members.map((m) => (
                    <option key={m.uid} value={m.uid}>
                      {m.displayName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="expense-category"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Category
                </label>
                <select
                  id="expense-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-800"
                >
                  {EXPENSE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="expense-date"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Purchase date
                </label>
                <input
                  id="expense-date"
                  type="date"
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-800"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-8">
                <label
                  htmlFor="expense-notes"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Store or receipt note (optional)
                </label>
                <input
                  id="expense-notes"
                  type="text"
                  value={notes}
                  maxLength={LIMITS.EXPENSE_NOTES_MAX}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Receipt # or items included"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-800"
                />
              </div>

              <div className="sm:col-span-4">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-900 hover:bg-emerald-950 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Log Purchase
                </button>
              </div>
            </div>

            {formError && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {formError}
              </p>
            )}
          </form>
        </section>
      </div>

      {/* Settlement Calculator + Category Breakdown */}
      {summary.expenseCount > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Minimal Settlements ("How to Settle Up") */}
          <section className="lg:col-span-6 hearth-card overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Suggested Monthly Settlements
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Fewest transfers to balance equal shares for {formatMonthLabel(selectedMonth)}
              </p>
            </div>
            <div className="p-6" data-testid="expense-settlements">
              {settlements.length === 0 ? (
                <p className="text-sm text-emerald-800 font-medium">
                  Everyone is already squared up for this month.
                </p>
              ) : (
                <ul className="space-y-3">
                  {settlements.map((s) => (
                    <li
                      key={`${s.fromUid}_${s.toUid}`}
                      className="flex items-center justify-between gap-3 px-4 py-3 rounded-lg bg-slate-50/90 border border-slate-200/80"
                    >
                      <div className="flex items-center gap-2 text-sm text-slate-800 min-w-0">
                        <span className="font-semibold text-slate-900 truncate">{s.fromName}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                        <span className="font-semibold text-emerald-900 truncate">{s.toName}</span>
                      </div>
                      <span className="font-mono tabular-nums text-sm font-semibold text-slate-900 shrink-0">
                        {formatCurrency(s.amountCents)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* Spending by Category */}
          <section className="lg:col-span-6 hearth-card overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Spending by Category
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Where household budget went in {formatMonthLabel(selectedMonth)}
              </p>
            </div>
            <div className="p-6 space-y-3.5">
              {summary.byCategory.map((cat) => {
                const pct =
                  summary.totalCents > 0
                    ? Math.round((cat.totalCents / summary.totalCents) * 100)
                    : 0;
                return (
                  <div key={cat.category} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800">
                        {cat.category}{' '}
                        <span className="text-slate-400 font-mono tabular-nums">({cat.count})</span>
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatCurrency(cat.totalCents)}{' '}
                        <span className="text-slate-400 font-normal">({pct}%)</span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-800 rounded-full transition-[width] duration-300 ease-out"
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* Monthly expense ledger */}
      <section className="hearth-card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Purchase Ledger · {formatMonthLabel(selectedMonth)}
            </h3>
            {monthExpenses.length > 0 && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-800" aria-hidden="true" />
                Export CSV
              </button>
            )}
          </div>
          <div
            role="tablist"
            aria-label="Filter expenses by category"
            className="hearth-segmented no-scrollbar flex items-center gap-1 overflow-x-auto max-w-full"
          >
            {(['All', ...EXPENSE_CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={categoryFilter === cat}
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {monthExpenses.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            No purchases logged for {formatMonthLabel(selectedMonth)}
            {categoryFilter !== 'All' ? ` under ${categoryFilter}` : ''}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse" data-testid="expenses-table">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">Date</th>
                  <th className="py-3 px-4">Purchase</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Paid By</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {monthExpenses.map((exp) => {
                  const payer = memberMap.get(exp.paidByUid);
                  const canDelete = isAdmin || exp.loggedByUid === currentUid;
                  return (
                    <tr key={exp.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-6 font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                        {exp.expenseDate}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-medium text-slate-900">{exp.description}</p>
                        {exp.notes && (
                          <p className="text-xs text-slate-500 mt-0.5">{exp.notes}</p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {exp.category}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <AvatarBadge
                            name={exp.paidByName}
                            color={payer?.avatarColor || 'slate'}
                            size="sm"
                          />
                          <span className="text-sm text-slate-800">{exp.paidByName}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatCurrency(exp.amountCents)}
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        {canDelete ? (
                          <button
                            type="button"
                            onClick={() => onDeleteExpense(exp.id)}
                            aria-label={`Delete expense "${exp.description}"`}
                            className="p-1.5 text-slate-400 hover:text-red-700 rounded-md transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
