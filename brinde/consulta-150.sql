-- Os 150 primeiros brindes (Copo Bucks) do devocional, no banco do portal-iecg.
-- Um brinde por pedido, qualquer que seja a quantidade de exemplares.
-- Usada no nó Postgres do n8n (somente leitura). A página /retirada-copos/ usa a mesma regra
-- (portal-iecg: server/services/brinde/primeirosBrindes.js).
--
-- Antes de usar, troque:
--   dev_iecg                  pelo schema de produção (variável DB_SCHEMA do portal)
--
-- Critérios:
--   * só pedidos com paymentStatus = 'confirmed'
--   * a ordem é a data de inscrição (createdAt); empate desempatado pelo código do pedido
--   * os 150 primeiros pedidos levam 1 copo cada
--
-- Uma linha por pedido contemplado.

SELECT
  ROW_NUMBER() OVER (ORDER BY r."createdAt", r."orderCode")                                AS posicao,
  r."orderCode"                                                                          AS order_code,
  TRIM(COALESCE(r."buyerData"->>'buyer_name', r."buyerData"->>'nome', r."buyerData"->>'name')) AS nome,
  LOWER(TRIM(COALESCE(r."buyerData"->>'buyer_email', r."buyerData"->>'email')))          AS email,
  -- campus: resposta do campo cujo nome ou rótulo tem "campus"; do comprador, senão dos inscritos.
  -- A resposta pode vir como texto ("IECG CENTRO") ou lista (["IECG CENTRO"]): lista vira "A, B".
  (SELECT v.texto
     FROM (
       SELECT o.ordem, o.key,
              NULLIF(TRIM(CASE jsonb_typeof(o.value)
                WHEN 'array' THEN (SELECT string_agg(NULLIF(TRIM(x), ''), ', ') FROM jsonb_array_elements_text(o.value) x)
                -- lista gravada como texto: '["A","B"]' -> 'A, B'
                WHEN 'string' THEN CASE WHEN o.value #>> '{}' ~ '^\s*\[.*\]\s*$'
                  THEN btrim(regexp_replace(btrim(o.value #>> '{}', ' []'), '"\s*,\s*"', ', ', 'g'), ' "')
                  ELSE o.value #>> '{}' END
                ELSE o.value #>> '{}'
              END), '') AS texto
         FROM (
           SELECT 0 AS ordem, b.key, b.value
             FROM jsonb_each(CASE WHEN jsonb_typeof(r."buyerData"::jsonb) = 'object'
                                  THEN r."buyerData"::jsonb ELSE '{}'::jsonb END) b
           UNION ALL
           SELECT a."attendeeNumber", t.key, t.value
             FROM dev_iecg."RegistrationAttendees" a,
                  jsonb_each(CASE WHEN jsonb_typeof(a."attendeeData"::jsonb) = 'object'
                                  THEN a."attendeeData"::jsonb ELSE '{}'::jsonb END) t
            WHERE a."registrationId" = r.id
         ) o
        WHERE o.key ILIKE '%campus%' OR o.key IN (
              SELECT f."fieldName" FROM dev_iecg."FormFields" f
               WHERE f."eventId" = r."eventId" AND (f."fieldName" ILIKE '%campus%' OR f."fieldLabel" ILIKE '%campus%'))
     ) v
    WHERE v.texto IS NOT NULL
    ORDER BY v.ordem LIMIT 1)                                                             AS campus,
  r."createdAt"                                                                          AS data_inscricao,
  GREATEST(COALESCE(r.quantity, 1), 1)                                                   AS exemplares,
  1                                                                                      AS copos
FROM dev_iecg."Registrations" r
JOIN dev_iecg."Events" e ON e.id = r."eventId"
WHERE e.slug = 'devocional-nao-temas-2027'
  AND r."paymentStatus" = 'confirmed'
ORDER BY r."createdAt", r."orderCode"
LIMIT 150;
