import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { config } from '../config.ts';
import { withTransaction } from '../db.ts';
import { type AuthedRequest, requireAuth } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { asyncHandler, HttpError } from '../middleware/security.ts';
import { createNotification } from '../services/notifications.ts';
import {
  detectDocumentMagicType,
  normalizeIndianPhone,
  sanitizeText,
  validateAndMaskAadhaar,
} from '../utils/validation.ts';

export interface EligibilityResult {
  eligible: boolean;
  computedSubsidyPct: number;
  estimatedSubsidy: number;
  farmerContribution: number;
  reasonsEn: string[];
  reasonsMr: string[];
  requiredDocs: string[];
}

export function evaluateSchemeEligibility(
  scheme: Record<string, unknown>,
  input: {
    ownership: string;
    landArea: number;
    aadhaarLinked: boolean;
    dbtEnabled: boolean;
  }
): EligibilityResult {
  const reasonsEn: string[] = [];
  const reasonsMr: string[] = [];
  const maxSubsidyPct = Number(scheme.max_subsidy_pct);
  const estimatedSubsidy = Number(scheme.estimated_subsidy);
  const farmerContribution = Number(scheme.farmer_contribution);
  const maxLandAcres = Number(scheme.max_land_acres || 10);
  const requiresLandowner = Boolean(scheme.requires_landowner);

  let requiredDocs: string[] = [];
  try {
    requiredDocs = JSON.parse(String(scheme.required_docs_json || '[]'));
  } catch {
    requiredDocs = [];
  }

  if (!input.aadhaarLinked) {
    reasonsEn.push('Aadhaar card must be linked with your bank account and land record.');
    reasonsMr.push('आधार कार्ड बँक खाते व जमीन नोंदीशी संलग्न असणे आवश्यक आहे.');
  }
  if (!input.dbtEnabled) {
    reasonsEn.push('Bank account must have DBT (Direct Benefit Transfer) enabled.');
    reasonsMr.push('बँक खाते डीबीटी (DBT) सक्षम असणे आवश्यक आहे.');
  }
  if (requiresLandowner && input.ownership !== 'Landowner') {
    reasonsEn.push(`${scheme.name_en} requires landowner status. Consider PMFBY crop insurance instead.`);
    reasonsMr.push(`${scheme.name_mr} साठी जमीन मालकी आवश्यक आहे. त्याऐवजी पीक विमा (PMFBY) निवडा.`);
  }
  if (!Number.isFinite(input.landArea) || input.landArea <= 0) {
    reasonsEn.push('Enter a valid cultivable land area greater than 0 acres.');
    reasonsMr.push('० एकरपेक्षा जास्त वैध लागवडीयोग्य क्षेत्र टाका.');
  } else if (input.landArea > maxLandAcres) {
    reasonsEn.push(`Land area exceeds the maximum cap of ${maxLandAcres} acres for this scheme.`);
    reasonsMr.push(`या योजनेसाठी कमाल मर्यादा ${maxLandAcres} एकर आहे.`);
  }

  const eligible = reasonsEn.length === 0;
  const computedSubsidyPct = eligible
    ? input.landArea <= 5
      ? maxSubsidyPct
      : Math.max(50, maxSubsidyPct - 15)
    : 0;

  return {
    eligible,
    computedSubsidyPct,
    estimatedSubsidy: eligible ? estimatedSubsidy : 0,
    farmerContribution: eligible ? farmerContribution : 0,
    reasonsEn,
    reasonsMr,
    requiredDocs,
  };
}

function mapSchemeRow(row: Record<string, unknown>) {
  let docs: string[] = [];
  try {
    docs = JSON.parse(String(row.required_docs_json || '[]'));
  } catch {
    docs = [];
  }
  return {
    id: String(row.id),
    nameEn: String(row.name_en),
    nameMr: String(row.name_mr),
    subsidyType: String(row.subsidy_type),
    descriptionEn: String(row.description_en || ''),
    descriptionMr: String(row.description_mr || ''),
    maxSubsidyPct: Number(row.max_subsidy_pct),
    estimatedSubsidy: Number(row.estimated_subsidy),
    farmerContribution: Number(row.farmer_contribution),
    maxLandAcres: Number(row.max_land_acres),
    requiresLandowner: Boolean(row.requires_landowner),
    docs,
  };
}

function mapApplicationRow(db: DatabaseSync, row: Record<string, unknown>) {
  const docs = db
    .prepare(
      `SELECT id, doc_name_en as nameEn, doc_name_mr as nameMr, original_name as fileName,
              mime_type as mimeType, size_bytes as sizeBytes, created_at as uploadedAt
       FROM scheme_documents WHERE application_ref = ? ORDER BY created_at ASC`
    )
    .all(String(row.ref_no)) as Record<string, unknown>[];

  const scheme = db
    .prepare('SELECT name_en, name_mr, subsidy_type FROM schemes WHERE id = ?')
    .get(String(row.scheme_id)) as { name_en: string; name_mr: string; subsidy_type: string } | undefined;

  let irrigation: string[] = [];
  try {
    irrigation = JSON.parse(String(row.irrigation_json || '[]'));
  } catch {
    irrigation = [];
  }

  return {
    refNo: String(row.ref_no),
    applicantUserId: String(row.applicant_user_id),
    schemeId: String(row.scheme_id),
    schemeNameEn: scheme?.name_en || String(row.scheme_id),
    schemeNameMr: scheme?.name_mr || '',
    schemeType: scheme?.subsidy_type || '',
    applicantName: String(row.applicant_name),
    aadhaar: String(row.aadhaar_masked),
    mobile: String(row.mobile),
    districtTaluka: String(row.district_taluka),
    surveyGutNo: String(row.survey_gut_no),
    landArea: Number(row.land_area),
    ownership: String(row.ownership) as 'Landowner' | 'Tenant' | 'Labourer',
    irrigation,
    computedSubsidyPct: Number(row.computed_subsidy_pct),
    subsidyAmount: Number(row.subsidy_amount),
    status: String(row.status) as 'Under Review' | 'Approved' | 'Needs Review' | 'Rejected',
    reviewNote: String(row.review_note || ''),
    submittedAt: new Date(String(row.created_at)).toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    documents: docs.map((d) => ({
      id: String(d.id),
      nameEn: String(d.nameEn),
      nameMr: String(d.nameMr || ''),
      fileName: String(d.fileName || ''),
      mimeType: String(d.mimeType || ''),
      sizeBytes: Number(d.sizeBytes || 0),
      uploaded: true,
    })),
  };
}

export function createSchemesRouter(db: DatabaseSync): Router {
  const router = Router();

  if (!fs.existsSync(config.documentDir)) {
    fs.mkdirSync(config.documentDir, { recursive: true });
  }

  const docUploadLimiter = createRateLimiter({
    namespace: 'scheme_doc_upload',
    maxRequests: 25,
    windowMs: 60 * 1000,
    keyFn: (req) => (req as AuthedRequest).user?.id || 'guest',
  });

  // GET /api/schemes — Active schemes catalog
  router.get(
    '/',
    asyncHandler((_req, res) => {
      const rows = db
        .prepare('SELECT * FROM schemes WHERE active = 1 ORDER BY name_en ASC')
        .all() as Record<string, unknown>[];
      res.status(200).json({ schemes: rows.map(mapSchemeRow) });
    })
  );

  // POST /api/schemes/check-eligibility — Server-side deterministic eligibility engine
  router.post(
    '/check-eligibility',
    asyncHandler((req, res) => {
      const schemeId = sanitizeText(req.body?.schemeId, 60);
      const scheme = db
        .prepare('SELECT * FROM schemes WHERE id = ? AND active = 1')
        .get(schemeId) as Record<string, unknown> | undefined;
      if (!scheme) {
        throw new HttpError(404, 'SCHEME_NOT_FOUND', 'Selected government scheme was not found.');
      }

      const ownership = sanitizeText(req.body?.ownership, 30);
      if (!['Landowner', 'Tenant', 'Labourer'].includes(ownership)) {
        throw new HttpError(400, 'INVALID_OWNERSHIP', 'Ownership must be Landowner, Tenant, or Labourer.');
      }

      const landArea = Number(req.body?.landArea);
      const aadhaarLinked = Boolean(req.body?.aadhaarLinked);
      const dbtEnabled = Boolean(req.body?.dbtEnabled);

      const result = evaluateSchemeEligibility(scheme, {
        ownership,
        landArea,
        aadhaarLinked,
        dbtEnabled,
      });

      res.status(200).json({
        scheme: mapSchemeRow(scheme),
        ...result,
      });
    })
  );

  // POST /api/schemes/documents — Authenticated private document upload (PDF/JPG/PNG/WebP)
  router.post(
    '/documents',
    requireAuth,
    docUploadLimiter,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const docNameEn = sanitizeText(req.body?.docNameEn, 80) || 'Supporting Document';
      const docNameMr = sanitizeText(req.body?.docNameMr, 80);
      const originalName = sanitizeText(req.body?.fileName || 'document', 120);
      const rawDataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';

      const match = rawDataUrl.match(
        /^data:(application\/pdf|image\/jpeg|image\/jpg|image\/png|image\/webp);base64,([A-Za-z0-9+/=]+)$/
      );
      if (!match) {
        throw new HttpError(
          400,
          'INVALID_DOCUMENT_FORMAT',
          'Only PDF, JPG, PNG, and WebP documents are supported.'
        );
      }

      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length === 0) {
        throw new HttpError(400, 'EMPTY_DOCUMENT', 'Document file is empty.');
      }
      if (buffer.length > config.maxUploadBytes) {
        throw new HttpError(413, 'DOCUMENT_TOO_LARGE', 'Document must be smaller than 5 MB.');
      }

      const detected = detectDocumentMagicType(buffer);
      if (!detected) {
        throw new HttpError(
          400,
          'INVALID_DOCUMENT_SIGNATURE',
          'File content does not match a valid PDF, JPG, PNG, or WebP document.'
        );
      }

      const docId = `doc-${crypto.randomUUID()}`;
      const storageFilename = `${docId}${detected.ext}`;
      const targetPath = path.join(config.documentDir, storageFilename);
      fs.writeFileSync(targetPath, buffer);

      db.prepare(
        `INSERT INTO scheme_documents (
          id, application_ref, uploader_user_id, doc_name_en, doc_name_mr,
          original_name, storage_filename, mime_type, size_bytes, created_at
        ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        docId,
        user.id,
        docNameEn,
        docNameMr,
        originalName,
        storageFilename,
        detected.mime,
        buffer.length,
        new Date().toISOString()
      );

      res.status(201).json({
        id: docId,
        nameEn: docNameEn,
        nameMr: docNameMr,
        fileName: originalName,
        mimeType: detected.mime,
        sizeBytes: buffer.length,
      });
    })
  );

  // GET /api/schemes/documents/:docId — Strictly owner or admin/moderator download
  router.get(
    '/documents/:docId',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const docId = sanitizeText(req.params.docId, 100);
      const doc = db
        .prepare('SELECT * FROM scheme_documents WHERE id = ?')
        .get(docId) as Record<string, unknown> | undefined;

      if (!doc) throw new HttpError(404, 'DOCUMENT_NOT_FOUND', 'Document not found.');

      const isPrivileged = user.role === 'admin' || user.role === 'moderator';
      if (doc.uploader_user_id !== user.id && !isPrivileged) {
        throw new HttpError(403, 'FORBIDDEN', 'You do not have permission to access this document.');
      }

      const resolved = path.resolve(config.documentDir, String(doc.storage_filename));
      const baseDir = path.resolve(config.documentDir);
      if (!resolved.startsWith(baseDir + path.sep) || !fs.existsSync(resolved)) {
        throw new HttpError(404, 'DOCUMENT_NOT_FOUND', 'Document file not found.');
      }

      res.setHeader('Content-Type', String(doc.mime_type));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      res.sendFile(resolved);
    })
  );

  // POST /api/schemes/applications — Submit application with server-side validation & eligibility check
  router.post(
    '/applications',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const body = (req.body || {}) as Record<string, unknown>;

      const rawKey = sanitizeText(body.idempotencyKey, 100);
      const idempotencyKey = rawKey && /^[a-zA-Z0-9_-]{8,100}$/.test(rawKey) ? rawKey : null;
      if (idempotencyKey) {
        const dup = db
          .prepare('SELECT * FROM scheme_applications WHERE idempotency_key = ?')
          .get(idempotencyKey) as Record<string, unknown> | undefined;
        if (dup) {
          res.status(200).json({ application: mapApplicationRow(db, dup), deduplicated: true });
          return;
        }
      }

      const schemeId = sanitizeText(body.schemeId, 60);
      const scheme = db
        .prepare('SELECT * FROM schemes WHERE id = ? AND active = 1')
        .get(schemeId) as Record<string, unknown> | undefined;
      if (!scheme) {
        throw new HttpError(404, 'SCHEME_NOT_FOUND', 'Selected scheme was not found.');
      }

      const errors: Record<string, string> = {};
      const applicantName = sanitizeText(body.applicantName, 120);
      if (applicantName.length < 2) errors.applicantName = 'Applicant full name is required';

      const aadhaarCheck = validateAndMaskAadhaar(body.aadhaar);
      if (!aadhaarCheck.valid) errors.aadhaar = aadhaarCheck.error || 'Invalid Aadhaar number';

      const phoneCheck = normalizeIndianPhone(body.mobile);
      if (!phoneCheck.valid) errors.mobile = phoneCheck.error || 'Invalid mobile number';

      const districtTaluka = sanitizeText(body.districtTaluka, 120);
      if (districtTaluka.length < 3) errors.districtTaluka = 'District and Taluka are required';

      const surveyGutNo = sanitizeText(body.surveyGutNo, 60);
      if (surveyGutNo.length < 2) errors.surveyGutNo = 'Survey / Gut number is required';

      const ownership = sanitizeText(body.ownership, 30);
      if (!['Landowner', 'Tenant', 'Labourer'].includes(ownership)) {
        errors.ownership = 'Select a valid ownership type';
      }

      const landArea = Number(body.landArea);
      if (!Number.isFinite(landArea) || landArea <= 0 || landArea > 100) {
        errors.landArea = 'Enter a valid land area in acres';
      }

      if (!body.declared) {
        errors.declared = 'Please confirm the declaration statement';
      }

      if (Object.keys(errors).length > 0) {
        throw new HttpError(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', errors);
      }

      // Recompute eligibility & subsidy strictly server-side
      const aadhaarLinked = body.aadhaarLinked !== false;
      const dbtEnabled = body.dbtEnabled !== false;
      const eligibility = evaluateSchemeEligibility(scheme, {
        ownership,
        landArea,
        aadhaarLinked,
        dbtEnabled,
      });

      if (!eligibility.eligible) {
        throw new HttpError(400, 'NOT_ELIGIBLE', eligibility.reasonsEn[0] || 'Applicant is not eligible.');
      }

      // Hash raw Aadhaar with SHA-256 (never persist plaintext Aadhaar!)
      const aadhaarHash = crypto
        .createHash('sha256')
        .update(`${aadhaarCheck.normalized}:pb_aadhaar_v1`)
        .digest('hex');

      // Prevent duplicate active application for same scheme + Aadhaar hash
      const existingActive = db
        .prepare(
          `SELECT ref_no FROM scheme_applications
           WHERE scheme_id = ? AND aadhaar_hash = ? AND status IN ('Under Review', 'Approved')`
        )
        .get(schemeId, aadhaarHash) as { ref_no: string } | undefined;
      if (existingActive) {
        throw new HttpError(
          409,
          'DUPLICATE_APPLICATION',
          `An active application (${existingActive.ref_no}) already exists for this scheme and Aadhaar.`
        );
      }

      const refNo = `PB-SCH-${new Date().getFullYear()}-${crypto.randomInt(1000, 9999)}`;
      const nowIso = new Date().toISOString();
      const irrigation = Array.isArray(body.irrigation)
        ? body.irrigation.map((v) => sanitizeText(v, 40)).filter(Boolean)
        : [];
      const documentIds = Array.isArray(body.documentIds)
        ? body.documentIds.map((v) => sanitizeText(v, 80)).filter(Boolean)
        : [];

      withTransaction(db, () => {
        db.prepare(
          `INSERT INTO scheme_applications (
            ref_no, applicant_user_id, scheme_id, applicant_name, aadhaar_masked, aadhaar_hash,
            mobile, district_taluka, survey_gut_no, land_area, ownership, irrigation_json,
            aadhaar_linked, dbt_enabled, computed_subsidy_pct, subsidy_amount,
            status, idempotency_key, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Under Review', ?, ?, ?)`
        ).run(
          refNo,
          user.id,
          schemeId,
          applicantName,
          aadhaarCheck.masked,
          aadhaarHash,
          phoneCheck.e164,
          districtTaluka,
          surveyGutNo,
          landArea,
          ownership,
          JSON.stringify(irrigation),
          aadhaarLinked ? 1 : 0,
          dbtEnabled ? 1 : 0,
          eligibility.computedSubsidyPct,
          eligibility.estimatedSubsidy,
          idempotencyKey,
          nowIso,
          nowIso
        );

        // Link uploaded documents owned by this user
        for (const docId of documentIds) {
          db.prepare(
            `UPDATE scheme_documents SET application_ref = ?
             WHERE id = ? AND uploader_user_id = ? AND application_ref IS NULL`
          ).run(refNo, docId, user.id);
        }

        // Audit log (zero raw Aadhaar or phone!)
        db.prepare(
          `INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, new_state, correlation_id, created_at)
           VALUES (?, ?, 'scheme_application_submitted', 'scheme_application', ?, 'Under Review', ?, ?)`
        ).run(`aud-${crypto.randomUUID()}`, user.id, refNo, authed.correlationId || '', nowIso);

        createNotification(db, {
          userId: user.id,
          title: `Scheme Application Submitted (${refNo})`,
          message: `Your application for ${scheme.name_en} is Under Review.`,
          targetScreen: 'scheme-success',
          entityId: refNo,
        });

        // Notify admins
        const admins = db
          .prepare("SELECT id FROM users WHERE role IN ('admin', 'moderator')")
          .all() as { id: string }[];
        for (const admin of admins) {
          createNotification(db, {
            userId: admin.id,
            title: `New Scheme Application (${refNo})`,
            message: `${applicantName} applied for ${scheme.name_en} (${districtTaluka}).`,
            targetScreen: 'admin',
            entityId: refNo,
          });
        }
      });

      const created = db
        .prepare('SELECT * FROM scheme_applications WHERE ref_no = ?')
        .get(refNo) as Record<string, unknown>;
      res.status(201).json({ application: mapApplicationRow(db, created), deduplicated: false });
    })
  );

  // GET /api/schemes/applications/mine — Current user's submitted applications
  router.get(
    '/applications/mine',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const rows = db
        .prepare('SELECT * FROM scheme_applications WHERE applicant_user_id = ? ORDER BY created_at DESC')
        .all(authed.user!.id) as Record<string, unknown>[];
      res.status(200).json({ applications: rows.map((r) => mapApplicationRow(db, r)) });
    })
  );

  // GET /api/schemes/applications/:refNo — Owner or admin/moderator only
  router.get(
    '/applications/:refNo',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const refNo = sanitizeText(req.params.refNo, 60);
      const row = db
        .prepare('SELECT * FROM scheme_applications WHERE ref_no = ?')
        .get(refNo) as Record<string, unknown> | undefined;
      if (!row) {
        throw new HttpError(404, 'APPLICATION_NOT_FOUND', 'Scheme application not found.');
      }
      const isPrivileged = user.role === 'admin' || user.role === 'moderator';
      if (row.applicant_user_id !== user.id && !isPrivileged) {
        throw new HttpError(403, 'FORBIDDEN', 'You do not have access to this application.');
      }
      res.status(200).json({ application: mapApplicationRow(db, row) });
    })
  );

  // GET /api/schemes/applications/:refNo/receipt — Downloadable acknowledgement receipt
  router.get(
    '/applications/:refNo/receipt',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const refNo = sanitizeText(req.params.refNo, 60);
      const row = db
        .prepare('SELECT * FROM scheme_applications WHERE ref_no = ?')
        .get(refNo) as Record<string, unknown> | undefined;
      if (!row) throw new HttpError(404, 'APPLICATION_NOT_FOUND', 'Scheme application not found.');
      const isPrivileged = user.role === 'admin' || user.role === 'moderator';
      if (row.applicant_user_id !== user.id && !isPrivileged) {
        throw new HttpError(403, 'FORBIDDEN', 'You do not have access to this receipt.');
      }

      const app = mapApplicationRow(db, row);
      const text = [
        'PEEKBAZAR GOVERNMENT SCHEME ACKNOWLEDGEMENT',
        '--------------------------------------------',
        `Reference No: ${app.refNo}`,
        `Status: ${app.status}`,
        `Submitted On: ${app.submittedAt}`,
        `Scheme: ${app.schemeNameEn} (${app.schemeNameMr})`,
        `Applicant: ${app.applicantName}`,
        `Aadhaar (Masked): ${app.aadhaar}`,
        `District & Taluka: ${app.districtTaluka}`,
        `Survey/Gut No: ${app.surveyGutNo}`,
        `Land Area: ${app.landArea} Acres (${app.ownership})`,
        `Subsidy Eligibility: ${app.computedSubsidyPct}% (Est. Rs. ${app.subsidyAmount.toLocaleString('en-IN')})`,
        `Documents Uploaded: ${app.documents.length}`,
        ...(app.reviewNote ? [`Reviewer Note: ${app.reviewNote}`] : []),
      ].join('\n');

      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="Peekbazar-Scheme-Receipt-${app.refNo}.txt"`);
      res.status(200).send(text);
    })
  );

  return router;
}
