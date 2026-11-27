import type { ReactNode } from 'react';

export interface TableColumn<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  className?: string;
}

interface ResultTableProps<T> {
  columns: TableColumn<T>[];
  rows: T[];
  emptyMessage: string;
  isLoading?: boolean;
  errorMessage?: string | null;
  maxHeightClass?: string;
}

export function ResultTable<T>({
  columns,
  rows,
  emptyMessage,
  isLoading = false,
  errorMessage = null,
  maxHeightClass = 'max-h-[420px]',
}: ResultTableProps<T>) {
  if (isLoading) {
    return (
      <div className="rounded border border-[#D9DEE5] bg-[#F2F4F7] p-8 text-center text-sm text-neutral-600">
        Processing records...
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div className="rounded border border-rose-300 bg-rose-50 p-6 text-sm text-rose-800">
        {errorMessage}
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="rounded border border-[#D9DEE5] bg-[#F2F4F7] p-8 text-center text-sm text-neutral-600">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className={`overflow-auto rounded border border-[#D9DEE5] bg-white ${maxHeightClass}`}>
      <table className="w-full border-collapse text-left text-sm">
        <thead className="sticky top-0 z-10 bg-[#F2F4F7] border-b border-[#D9DEE5] text-xs uppercase tracking-wider text-[#171717]">
          <tr>
            {columns.map((col) => (
              <th key={col.key} className={`px-4 py-3 font-bold ${col.className || ''}`}>
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#D9DEE5]">
          {rows.map((row, idx) => (
            <tr key={idx} className="hover:bg-[#F2F4F7]/70 transition-colors">
              {columns.map((col) => (
                <td key={col.key} className={`px-4 py-2.5 text-[#171717] ${col.className || ''}`}>
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
