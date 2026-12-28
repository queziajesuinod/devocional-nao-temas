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
  -- campus: resposta do campo cujo nome ou rótulo tem "campus"; do comprador, senão dos inscritos
  (SELECT NULLIF(TRIM(v.value), '')
     FROM (
       SELECT 0 AS ordem, b.key, b.value FROM json_each_text(r."buyerData") b
       UNION ALL
       SELECT a."attendeeNumber", t.key, t.value
         FROM dev_iecg."RegistrationAttendees" a, json_each_text(a."attendeeData") t
        WHERE a."registrationId" = r.id
     ) v
    WHERE NULLIF(TRIM(v.value), '') IS NOT NULL
      AND (v.key ILIKE '%campus%' OR v.key IN (
            SELECT f."fieldName" FROM dev_iecg."FormFields" f
             WHERE f."eventId" = r."eventId" AND (f."fieldName" ILIKE '%campus%' OR f."fieldLabel" ILIKE '%campus%')))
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
