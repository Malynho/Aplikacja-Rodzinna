import { useTranslation } from 'react-i18next'
import type { ExportGroup } from './pantryExport'

const KEYS = ['name', 'ist', 'soll', 'min', 'unit', 'missing'] as const

// Plain table for the browser's print dialog / "save as PDF"; invisible on screen (see @media print in styles.css).
export function PantryPrint({ groups }: { groups: ExportGroup[] }) {
  const { t } = useTranslation()
  return (
    <div className="pantry-print">
      <h1>{t('kitchen.tabs.pantry')}</h1>
      <p>{new Date().toLocaleDateString()}</p>
      <table>
        <thead>
          <tr>
            {KEYS.map((k) => (
              <th key={k}>{t(`kitchen.pantry.export.columns.${k}`)}</th>
            ))}
          </tr>
        </thead>
        {groups.map((g) => (
          <tbody key={g.category}>
            <tr className="group">
              <th colSpan={KEYS.length}>{g.title}</th>
            </tr>
            {g.rows.map((r, i) => (
              <tr key={i}>
                {KEYS.map((k) => (
                  <td key={k} className={k === 'name' || k === 'unit' ? undefined : 'num'}>
                    {r[k] || (typeof r[k] === 'number' ? 0 : '')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  )
}
