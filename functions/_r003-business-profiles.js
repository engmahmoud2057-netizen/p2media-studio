/**
 * P2Media R003 Stage 6 — Industry Business Profiles (Media v1, Travel, Commerce)
 * ==============================================================================
 * Isolated domain profiles plugged into `_r003-business-kernel.js` with ZERO edits to the shared kernel (OCP / G13).
 * Media-specific rules stay inside `MEDIA_YOUTUBE_PROFILE_V1`; Travel & Commerce have zero YouTube/Media coupling.
 */

export const MEDIA_YOUTUBE_PROFILE_V1 = Object.freeze({
  profile_id: 'media.youtube.v1',
  business_type: 'media',
  version: '1.0.0',
  capabilities: Object.freeze(['research', 'plan', 'compose', 'quality_review', 'publish']),
  workflows: Object.freeze(['daily_editorial_plan', 'content_production']),
  artifact_types: Object.freeze(['content_brief', 'script', 'rendered_video', 'publish_receipt']),
  metric_definitions: Object.freeze(['accepted_content', 'watch_time', 'retention', 'verified_publication']),
  policy_refs: Object.freeze(['tenant_isolation', 'media_content_policy', 'publish_approval']),
  connector_refs: Object.freeze(['youtube']),
  schedule: Object.freeze({ timezone: 'Africa/Cairo', rules_ref: 'media_schedule' }),
  evaluateDomainGuard({ payload = {} }) {
    if (payload.religious_profile === true && payload.contains_music === true) {
      return { allowed: false, reason: 'POLICY_MUSIC_FORBIDDEN_ON_RELIGIOUS_PROFILE' };
    }
    if (payload.quran_tts_requested === true) {
      return { allowed: false, reason: 'POLICY_QURAN_TTS_FORBIDDEN' };
    }
    if (!String(payload.title_ar || '').trim()) {
      return { allowed: false, reason: 'MEDIA_TITLE_REQUIRED' };
    }
    return { allowed: true };
  },
  buildWorkflowPlan({ scope, workflowId, payload = {} }) {
    const publishRequested = workflowId === 'content_production' && payload.publish === true;
    return {
      requires_external_effect: publishRequested,
      effect_operation: 'publish',
      idempotency_key: `media:${scope[0]}:${scope[1]}:${payload.episode_id || 'ep'}`,
      artifact: {
        type: publishRequested ? 'rendered_video' : 'content_brief',
        episode_id: payload.episode_id || null,
        title_ar: payload.title_ar,
      },
    };
  },
});

export const TRAVEL_AVIATION_PROFILE_V1 = Object.freeze({
  profile_id: 'travel.aviation.v1',
  business_type: 'travel',
  version: '1.0.0',
  capabilities: Object.freeze(['fare_research', 'itinerary_plan', 'booking_approval', 'book_reservation']),
  workflows: Object.freeze(['quote_and_itinerary', 'confirmed_booking']),
  artifact_types: Object.freeze(['verified_quote', 'itinerary', 'booking_receipt']),
  metric_definitions: Object.freeze(['qualified_inquiries', 'confirmed_bookings', 'quote_conversion_rate']),
  policy_refs: Object.freeze(['tenant_isolation', 'fare_freshness_policy', 'traveler_consent_policy']),
  connector_refs: Object.freeze(['gds_booking_sim']),
  schedule: Object.freeze({ timezone: 'Africa/Cairo', rules_ref: 'travel_schedule' }),
  evaluateDomainGuard({ payload = {}, nowIso }) {
    const nowMs = Date.parse(nowIso || new Date().toISOString());
    const expiresMs = Date.parse(String(payload.quote_expires_at || ''));
    if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) {
      return { allowed: false, reason: 'quote_expired' };
    }
    if (Number(payload.seats_available || 0) < Number(payload.passengers || 1)) {
      return { allowed: false, reason: 'insufficient_seat_availability' };
    }
    if (!String(payload.origin || '').trim() || !String(payload.destination || '').trim()) {
      return { allowed: false, reason: 'route_endpoints_required' };
    }
    return { allowed: true };
  },
  buildWorkflowPlan({ scope, workflowId, payload = {} }) {
    const bookingRequested = workflowId === 'confirmed_booking';
    return {
      requires_external_effect: bookingRequested,
      effect_operation: 'booking',
      idempotency_key: `travel:${scope[0]}:${scope[1]}:${payload.quote_id || 'q'}`,
      artifact: {
        type: bookingRequested ? 'itinerary' : 'verified_quote',
        quote_id: payload.quote_id,
        route: `${payload.origin}-${payload.destination}`,
        fare_usd: Number(payload.fare_usd || 0),
        quote_expires_at: payload.quote_expires_at,
      },
    };
  },
});

export const COMMERCE_STORE_PROFILE_V1 = Object.freeze({
  profile_id: 'commerce.store.v1',
  business_type: 'commerce',
  version: '1.0.0',
  capabilities: Object.freeze(['product_research', 'catalog_listing', 'order_fulfillment', 'refund_approval']),
  workflows: Object.freeze(['catalog_update', 'order_checkout']),
  artifact_types: Object.freeze(['listing', 'order_confirmation', 'return_request']),
  metric_definitions: Object.freeze(['fulfilled_orders', 'gross_margin_pct', 'return_rate_pct']),
  policy_refs: Object.freeze(['tenant_isolation', 'inventory_integrity_policy', 'buyer_consent_policy']),
  connector_refs: Object.freeze(['commerce_erp_sim']),
  schedule: Object.freeze({ timezone: 'Africa/Cairo', rules_ref: 'commerce_schedule' }),
  evaluateDomainGuard({ payload = {} }) {
    const qty = Number(payload.requested_qty || 0);
    const stock = Number(payload.available_stock || 0);
    if (!Number.isInteger(qty) || qty < 1 || stock < qty) {
      return { allowed: false, reason: 'insufficient_stock' };
    }
    if (!Number.isFinite(Number(payload.unit_price)) || Number(payload.unit_price) <= 0) {
      return { allowed: false, reason: 'invalid_unit_price' };
    }
    if (payload.catalog_price !== undefined && Number(payload.catalog_price) !== Number(payload.unit_price)) {
      return { allowed: false, reason: 'price_mismatch' };
    }
    return { allowed: true };
  },
  buildWorkflowPlan({ scope, workflowId, payload = {} }) {
    const checkoutRequested = workflowId === 'order_checkout';
    return {
      requires_external_effect: checkoutRequested,
      effect_operation: 'order',
      idempotency_key: `commerce:${scope[0]}:${scope[1]}:${payload.order_ref || 'ord'}`,
      artifact: {
        type: checkoutRequested ? 'order_confirmation' : 'listing',
        sku: payload.sku,
        qty: Number(payload.requested_qty),
        total_amount: Number((Number(payload.requested_qty) * Number(payload.unit_price)).toFixed(2)),
      },
    };
  },
});
