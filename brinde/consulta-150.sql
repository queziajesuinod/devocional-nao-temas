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
  -- campus: primeiro campo do formulário com "campus" no nome; do comprador, senão do 1º inscrito
  COALESCE(
    (SELECT NULLIF(TRIM(b.value), '') FROM json_each_text(r."buyerData") b
      WHERE b.key ILIKE '%campus%' AND NULLIF(TRIM(b.value), '') IS NOT NULL LIMIT 1),
    (SELECT NULLIF(TRIM(t.value), '')
       FROM dev_iecg."RegistrationAttendees" a, json_each_text(a."attendeeData") t
      WHERE a."registrationId" = r.id AND t.key ILIKE '%campus%' AND NULLIF(TRIM(t.value), '') IS NOT NULL
      ORDER BY a."attendeeNumber" LIMIT 1)
  )                                                                                      AS campus,
  r."createdAt"                                                                          AS data_inscricao,
  GREATEST(COALESCE(r.quantity, 1), 1)                                                   AS exemplares,
  1                                                                                      AS copos
FROM dev_iecg."Registrations" r
JOIN dev_iecg."Events" e ON e.id = r."eventId"
WHERE e.slug = 'devocional-nao-temas-2027'
  AND r."paymentStatus" = 'confirmed'
ORDER BY r."createdAt", r."orderCode"
LIMIT 150;
