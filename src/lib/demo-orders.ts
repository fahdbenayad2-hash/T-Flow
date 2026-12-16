import { STATUS } from './sheet-mapping'
import type { Order } from './types'

/**
 * Sample orders served only in local demo mode (placeholder Supabase URL and
 * no APPS_SCRIPT_URL). They let every screen render realistic content for
 * reviews and screenshots without touching a real store's data.
 * All names and phone numbers are fictional.
 */

const CUSTOMERS = [
  ['أمينة بن علي', '0550123401', 'الجزائر', 'باب الزوار'],
  ['سارة مزياني', '0661234502', 'وهران', 'بئر الجير'],
  ['ياسين قاسمي', '0770345603', 'قسنطينة', 'الخروب'],
  ['نور الهدى سعدي', '0552456704', 'سطيف', 'العلمة'],
  ['محمد أمين بوزيد', '0662567805', 'البليدة', 'بوفاريك'],
  ['هاجر لعريبي', '0771678906', 'تيزي وزو', 'ذراع بن خدة'],
  ['إكرام حمدي', '0553789007', 'باتنة', 'باتنة'],
  ['رانية شريف', '0663890108', 'عنابة', 'البوني'],
  ['خديجة بلقاسم', '0772901209', 'بجاية', 'أقبو'],
  ['منال زروقي', '0554012310', 'تلمسان', 'منصورة'],
  ['عبد الرحمن حداد', '0664123411', 'الشلف', 'تنس'],
  ['ليلى بوعلام', '0773234512', 'المدية', 'البرواقية'],
] as const

const PRODUCTS = [
  ['طقم بيجاما صيفية', 2500, ['وردي', 'أزرق', 'رمادي']],
  ['عباية يومية بجيوب', 4800, ['أسود', 'بني', 'كحلي']],
  ['جلباب سرين', 5200, ['أسود', 'زيتي']],
  ['طقم ندى', 3900, ['بيج', 'أخضر']],
] as const

const SIZES = ['S', 'M', 'L', 'XL']

// Weighted so the demo looks like a real week: mostly delivered or moving.
const STATUS_CYCLE = [
  STATUS.DELIVERED,
  STATUS.CONFIRMED,
  STATUS.SHIPPED,
  STATUS.PROCESSING,
  STATUS.DELIVERED,
  STATUS.NO_ANSWER,
  STATUS.PREPARING,
  STATUS.DELIVERED,
  STATUS.CANCELLED,
  STATUS.SHIPPED,
  STATUS.CONFIRMED,
  STATUS.PROCESSING,
]

function sheetDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}:00`
}

export function buildDemoOrders(now: Date = new Date()): Order[] {
  const fetchedAt = now.getTime()
  const orders: Order[] = []

  for (let i = 0; i < 36; i++) {
    const [customerName, basePhone, wilaya, baladiya] = CUSTOMERS[i % CUSTOMERS.length]
    // Each order gets its own number, except a couple of real repeat buyers.
    const phone =
      i === 12 || i === 24 ? basePhone : basePhone.slice(0, 8) + String(i).padStart(2, '0')
    const [product, price, colors] = PRODUCTS[(i * 7) % PRODUCTS.length]
    const quantity = i % 5 === 0 ? 2 : 1
    // Spread orders over the last 14 days, newest first, a few hours apart.
    const ordered = new Date(now.getTime() - i * 9.5 * 60 * 60 * 1000)
    ordered.setSeconds(0, 0)

    orders.push({
      _row: i + 2,
      order_id: `DEMO-${String(1000 + i)}`,
      customerName,
      phone,
      wilaya,
      baladiya,
      address: `حي ${baladiya}، عمارة ${(i % 9) + 1}`,
      notes: i % 6 === 0 ? 'الاتصال بعد الساعة 5 مساءً' : '',
      product,
      color: colors[i % colors.length],
      size: SIZES[i % SIZES.length],
      price: price * quantity,
      quantity,
      deliveryType: i % 3 === 0 ? 'مكتب' : 'منزل',
      date: sheetDate(ordered),
      // The newest orders are still waiting for confirmation.
      status: i < 3 ? STATUS.PROCESSING : STATUS_CYCLE[i % STATUS_CYCLE.length],
      lastModified: fetchedAt,
    })
  }

  return orders
}
