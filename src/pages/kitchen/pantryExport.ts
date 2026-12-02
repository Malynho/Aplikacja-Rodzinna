import type { TFunction } from 'i18next'
import i18n from '../../i18n'
import { CATEGORIES, productName, type Category, type PantryItem, type Product } from './products'

export interface ExportRow {
  name: string
  category: string
  ist: number
  soll: number
  min: number
  unit: string // package size label, e.g. "500 g" ('' when none)
  missing: number // Soll minus Ist, never below 0
}

export interface ExportGroup {
  category: Category
  title: string
  rows: ExportRow[]
}

// Tracked products (stock or target set) grouped by category, sorted by name; shared by the Excel file and the print view.
export function pantryGroups(products: Product[], pantry: Map<string, PantryItem>, t: TFunction): ExportGroup[] {
  const numberFormat = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 3 })
  return CATEGORIES.map((category) => {
    const title = t(`kitchen.categories.${category}`)
    const rows = products
      .filter((p) => p.category === category)
      .flatMap((p) => {
        const r = pantry.get(p.id)
        if (!r || (r.ist === 0 && r.soll === 0)) return []
        const unit = p.pack_size != null && p.pack_unit ? `${numberFormat.format(p.pack_size)} ${t(`kitchen.units.${p.pack_unit}`)}` : ''
        return [{ name: productName(p, t), category: title, ist: r.ist, soll: r.soll, min: r.min_qty, unit, missing: Math.max(0, r.soll - r.ist) }]
      })
      .sort((a, b) => a.name.localeCompare(b.name, i18n.language))
    return { category, title, rows }
  }).filter((g) => g.rows.length > 0)
}

// Builds an .xlsx in the browser (nothing is sent anywhere) and downloads it. A4, header row repeated on every page.
export async function downloadPantryXlsx(groups: ExportGroup[], t: TFunction) {
  const { Workbook } = await import('exceljs') // loaded only when needed
  const wb = new Workbook()
  const ws = wb.addWorksheet(t('kitchen.tabs.pantry'), {
    pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:1' },
    views: [{ state: 'frozen', ySplit: 1 }],
  })
  const keys = ['name', 'category', 'ist', 'soll', 'min', 'unit', 'missing'] as const
  ws.columns = keys.map((key) => ({
    key,
    header: t(`kitchen.pantry.export.columns.${key}`),
    width: key === 'name' ? 34 : key === 'category' ? 24 : key === 'unit' ? 14 : 10,
  }))
  const head = ws.getRow(1)
  head.font = { bold: true }
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5E5EA' } }
  keys.slice(2).forEach((_, i) => (head.getCell(i + 3).alignment = { horizontal: i === 3 ? 'left' : 'right' }))

  for (const group of groups) {
    const title = ws.addRow([group.title])
    ws.mergeCells(title.number, 1, title.number, keys.length)
    title.font = { bold: true }
    title.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F7' } }
    for (const row of group.rows) ws.addRow(row)
  }
  ws.eachRow((row) => row.eachCell((c) => (c.border = { bottom: { style: 'thin', color: { argb: 'FFD1D1D6' } } })))

  const blob = new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${t('kitchen.tabs.pantry')}-${new Date().toISOString().slice(0, 10)}.xlsx`
  a.click()
  URL.revokeObjectURL(url)
}
