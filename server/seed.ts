import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { config } from './config.ts';
import { IMAGES, INITIAL_LISTINGS, SCHEMES } from '../src/data/seed.ts';

const CROPS_SEED = [
  { id: 'crop-onion', slug: 'onion', name_en: 'Onion', name_mr: 'कांदा', category: 'Vegetables', default_unit: 'Quintal', default_price_unit: 'Quintal', default_image: IMAGES.redOnion, aliases: 'kanda,red onion,white onion,lasalgaon onion,कांदा,लाल कांदा,पांढरा कांदा' },
  { id: 'crop-tomato', slug: 'tomato', name_en: 'Tomato', name_mr: 'टोमॅटो', category: 'Vegetables', default_unit: 'Quintal', default_price_unit: 'Quintal', default_image: IMAGES.tomatoes, aliases: 'tamatar,hybrid tomato,टोमॅटो' },
  { id: 'crop-wheat', slug: 'wheat', name_en: 'Wheat', name_mr: 'गहू', category: 'Grains', default_unit: 'Quintal', default_price_unit: 'Quintal', default_image: IMAGES.wheat, aliases: 'gahu,lokwan,sharbati,गहू,लोकवान' },
  { id: 'crop-cotton', slug: 'cotton', name_en: 'Cotton', name_mr: 'कापूस', category: 'Spices & Cash Crops', default_unit: 'Quintal', default_price_unit: 'Quintal', default_image: IMAGES.cotton, aliases: 'kapus,bt cotton,कापूस' },
  { id: 'crop-soybean', slug: 'soybean', name_en: 'Soybean', name_mr: 'सोयाबीन', category: 'Grains', default_unit: 'Quintal', default_price_unit: 'Quintal', default_image: IMAGES.soybean, aliases: 'soya,soyabean,सोयाबीन' },
  { id: 'crop-mango', slug: 'mango', name_en: 'Alphonso Mango', name_mr: 'हापूस आंबा', category: 'Fruits', default_unit: 'Dozen', default_price_unit: 'Dozen', default_image: IMAGES.mango, aliases: 'hapus,aamba,amba,devgad,ratnagiri,आंबा,हापूस' },
  { id: 'crop-banana', slug: 'banana', name_en: 'Banana', name_mr: 'केळी', category: 'Fruits', default_unit: 'Dozen', default_price_unit: 'Dozen', default_image: IMAGES.banana, aliases: 'keli,cavendish,केळी' },
  { id: 'crop-potato', slug: 'potato', name_en: 'Potato', name_mr: 'बटाटा', category: 'Vegetables', default_unit: 'Quintal', default_price_unit: 'Quintal', default_image: IMAGES.potatoes, aliases: 'batata,aaloo,बटाटा' },
  { id: 'crop-orange', slug: 'orange', name_en: 'Orange', name_mr: 'संत्री', category: 'Fruits', default_unit: 'Quintal', default_price_unit: 'Quintal', default_image: IMAGES.oranges, aliases: 'santra,santri,nagpur orange,संत्री' },
  { id: 'crop-pomegranate', slug: 'pomegranate', name_en: 'Pomegranate', name_mr: 'डाळिंब', category: 'Fruits', default_unit: 'Quintal', default_price_unit: 'Quintal', default_image: IMAGES.oranges, aliases: 'dalimb,bhagwa,डाळिंब' },
  { id: 'crop-spinach', slug: 'spinach', name_en: 'Spinach', name_mr: 'पालक', category: 'Organic', default_unit: 'Bunches', default_price_unit: 'Bunch', default_image: IMAGES.spinach, aliases: 'palak,पालक,भाजी' },
  { id: 'crop-bajra', slug: 'bajra', name_en: 'Bajra', name_mr: 'बाजरी', category: 'Grains', default_unit: 'Quintal', default_price_unit: 'Quintal', default_image: IMAGES.wheatSeller, aliases: 'bajri,millet,बाजरी' },
];

const LOCATIONS_SEED = [
  ['Nashik', 'Lasalgaon'],
  ['Nashik', 'Niphad'],
  ['Nashik', 'Pimplas'],
  ['Nashik', 'Chandwad'],
  ['Pune', 'Manchar'],
  ['Pune', 'Junnar'],
  ['Pune', 'Baramati'],
  ['Ahmednagar', 'Rahuri'],
  ['Nagpur', 'Katol'],
  ['Satara', 'Wai'],
  ['Sindhudurg', 'Devgad'],
  ['Jalgaon', 'Jalgaon'],
  ['Latur', 'Latur'],
  ['Yavatmal', 'Yavatmal'],
  ['Kolhapur', 'Kolhapur'],
  ['Solapur', 'Solapur'],
  ['Sangli', 'Sangli'],
  ['Ratnagiri', 'Ratnagiri'],
];

function inferCropId(nameEn: string): string | null {
  const lower = nameEn.toLowerCase();
  const match = CROPS_SEED.find((c) => lower.includes(c.slug));
  return match ? match.id : null;
}

export function seedDatabase(db: DatabaseSync): void {
  const now = new Date();
  const nowIso = now.toISOString();

  // Always ensure reference taxonomy exists (idempotent)
  const insertCrop = db.prepare(`
    INSERT OR IGNORE INTO crops (id, slug, name_en, name_mr, category, default_unit, default_price_unit, default_image, aliases)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const crop of CROPS_SEED) {
    insertCrop.run(
      crop.id,
      crop.slug,
      crop.name_en,
      crop.name_mr,
      crop.category,
      crop.default_unit,
      crop.default_price_unit,
      crop.default_image,
      crop.aliases
    );
  }

  const insertLocation = db.prepare(`
    INSERT OR IGNORE INTO locations (id, district, village, state)
    VALUES (?, ?, ?, 'Maharashtra')
  `);
  for (const [district, village] of LOCATIONS_SEED) {
    const id = `loc-${district.toLowerCase()}-${village.toLowerCase()}`.replace(/[^a-z0-9-]/g, '-');
    insertLocation.run(id, district, village);
  }

  // Always ensure government scheme catalog exists (idempotent)
  const schemeMeta: Record<string, { descEn: string; descMr: string; maxAcres: number; requiresOwner: number }> = {
    'pm-kusum': {
      descEn: 'Solar-powered agricultural irrigation pump subsidy for Maharashtra landowners.',
      descMr: 'महाराष्ट्रातील शेतजमीन मालकांसाठी सौर कृषी पंप अनुदान योजना.',
      maxAcres: 10,
      requiresOwner: 1,
    },
    'pm-kisan': {
      descEn: 'Annual direct income support transferred directly to DBT-enabled bank accounts.',
      descMr: 'डीबीटी सक्षम बँक खात्यात थेट वार्षिक आर्थिक मदत.',
      maxAcres: 10,
      requiresOwner: 1,
    },
    pmfby: {
      descEn: 'Affordable crop insurance protecting farmers against natural calamities and yield loss.',
      descMr: 'नैसर्गिक आपत्ती व पीक नुकसानापासून संरक्षण देणारी पीक विमा योजना.',
      maxAcres: 25,
      requiresOwner: 0,
    },
  };

  const insertScheme = db.prepare(`
    INSERT OR IGNORE INTO schemes (
      id, name_en, name_mr, subsidy_type, description_en, description_mr,
      max_subsidy_pct, estimated_subsidy, farmer_contribution, max_land_acres,
      requires_landowner, required_docs_json, active, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  for (const s of SCHEMES) {
    const meta = schemeMeta[s.id] || { descEn: '', descMr: '', maxAcres: 10, requiresOwner: 1 };
    insertScheme.run(
      s.id,
      s.nameEn,
      s.nameMr,
      s.subsidyType,
      meta.descEn,
      meta.descMr,
      s.maxSubsidyPct,
      s.estimatedSubsidy,
      s.farmerContribution,
      meta.maxAcres,
      meta.requiresOwner,
      JSON.stringify(s.docs),
      nowIso
    );
  }

  // Only seed initial accounts and listings if database is empty
  const userCountRow = db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
  if (userCountRow.count === 0) {
    const insertUser = db.prepare(`
      INSERT OR IGNORE INTO users (
        id, phone, name, name_mr, role, location, village, district, language,
        delivery_address, avatar_url, verified, notifications_enabled, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'bilingual', ?, ?, 1, 1, ?, ?)
    `);

    insertUser.run(
      'usr-farmer-kisanrao',
      '+919876543212',
      'Kisanrao Deshmukh',
      'किसानराव देशमुख',
      'farmer',
      'Lasalgaon, Nashik, Maharashtra',
      'Lasalgaon',
      'Nashik',
      'Lasalgaon Mandi Road, Nashik - 422306',
      IMAGES.farmerKisanrao,
      nowIso,
      nowIso
    );

    insertUser.run(
      'usr-buyer-rahul',
      '+919876543210',
      'Rahul Patil',
      'राहुल पाटील',
      'buyer',
      'Nashik Wholesale Mandi, Maharashtra',
      'Nashik',
      'Nashik',
      'APMC Market Yard, Gala No. 42, Nashik Wholesale Mandi, Maharashtra - 422003',
      IMAGES.buyerRahul,
      nowIso,
      nowIso
    );

    insertUser.run(
      'usr-admin-root',
      '+919800000001',
      'Peekbazar Admin',
      'प्रशासकीय व्यवस्थापक',
      'admin',
      'APMC State HQ, Pune',
      'Pune',
      'Pune',
      'APMC State HQ, Market Yard, Pune - 411037',
      IMAGES.adminPortrait,
      nowIso,
      nowIso
    );
  }

  const listingCountRow = db.prepare('SELECT COUNT(*) as count FROM listings').get() as { count: number };
  if (listingCountRow.count === 0) {
    const insertListing = db.prepare(`
      INSERT OR IGNORE INTO listings (
        id, owner_id, crop_id, name_en, name_mr, category, district, village,
        quantity, unit, price, price_unit, grade, is_organic,
        seller_name, seller_name_mr, seller_phone, seller_avatar,
        image_url, description, status, verified, views, calls,
        idempotency_key, published_at, expires_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    INITIAL_LISTINGS.forEach((item, index) => {
      // Stagger published_at descending so default newest-first ordering preserves natural order
      const publishedDate = new Date(now.getTime() - (index + 1) * 3 * 60 * 60 * 1000);
      const expiryDate = new Date(
        publishedDate.getTime() + config.listingExpiryDays * 24 * 60 * 60 * 1000
      );
      const ownerId = item.ownedByFarmer ? 'usr-farmer-kisanrao' : null;
      const cropId = inferCropId(item.nameEn);
      const status = item.status === 'expired' ? 'expired' : 'active';

      insertListing.run(
        item.id,
        ownerId,
        cropId,
        item.nameEn,
        item.nameMr,
        item.category,
        item.district,
        item.village,
        item.quantity,
        item.unit,
        item.price,
        item.priceUnit,
        item.grade,
        item.isOrganic ? 1 : 0,
        item.sellerName,
        item.sellerNameMr,
        item.sellerPhone,
        item.sellerAvatar || '',
        item.imageUrl,
        item.description || '',
        status,
        item.verified ? 1 : 0,
        item.views,
        item.calls,
        `seed-${item.id}`,
        publishedDate.toISOString(),
        expiryDate.toISOString(),
        publishedDate.toISOString(),
        publishedDate.toISOString()
      );
    });

    // Seed initial saved watchlist for the default buyer account
    const insertSaved = db.prepare(`
      INSERT OR IGNORE INTO saved_listings (user_id, listing_id, created_at)
      VALUES (?, ?, ?)
    `);
    for (const listingId of ['lst-1', 'lst-11', 'lst-12']) {
      insertSaved.run('usr-buyer-rahul', listingId, nowIso);
    }

    // Record seed audit entry
    db.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, reason, correlation_id, created_at)
      VALUES (?, 'usr-admin-root', 'system_seed', 'database', 'initial', 'Initial Maharashtra marketplace catalog seeded', ?, ?)
    `).run(`aud-${crypto.randomUUID()}`, 'boot-seed', nowIso);
  }
}
