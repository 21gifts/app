# Fiat amounts

This rule is binding for every screen, every stored amount, and every review.
It wins over any sentence that replaces a stored fiat figure with the current
spot, a later daily close, or a round trip through sats. Every amount still
shows bitcoin and one fiat figure. A shop payment opened for an amount typed
in bitcoin shows only bitcoin. The minted fallback still shows the spot. The
**By month** bars on `/stats` show only the unit selected on their ₿ | fiat
control (user decision 2026-11-11).

The supported currencies are USD, CHF, EUR, and PHP. The rule is the same for
each of them. No currency is special.

## A committed amount keeps the figures fixed when it was created

A payment, charge, gift, loan, ask, repayment, or any other amount that already
exists shows the fiat figures fixed at that moment. It never shows a figure
computed later.

If a person types an amount in one currency, that exact amount is what every
later screen shows in that currency. Typing 5.00 in a currency stores 5.00 and
shows 5.00. It is never derived again from the sats. Converting those sats
back through any rate, including the rate used at that moment and including a
stored daily close, can round 5.00 to 4.99. That rounding is forbidden for the
currency that was typed.

The other supported currencies are the amounts frozen at that same moment.
Later screens show those frozen strings. They do not recompute them.

Every amount shows bitcoin and one fiat figure, except a shop payment opened
for an amount typed in bitcoin. The **By month** bars on `/stats` show only
the unit selected on their ₿ | fiat control (user decision 2026-11-11).
A stored string is that figure, shown as-is. A missing frozen string is not
written back and is not filled from a daily close. The fiat shown beside the
bitcoin is then the
current spot in the viewer's currency. Bitcoin stands alone only when that
spot is not available yet. A shop payment opened for an amount the payer
typed in bitcoin also shows only bitcoin. So does a payment without a stored
figure in the public Fond payment list, as long as the api announces no price
change (see [ui.md](ui.md#money)).

A shop payment opened for an amount the payer typed in bitcoin shows only
bitcoin, even when the spot is available. The spot is not drawn under that
amount and is not stored on it. The minted fallback for that amount still
shows the current spot beside the bitcoin, and that spot is not stored.
A till charge on that pay link still shows the figure stored with the
charge, or the current spot when no figure was stored.

## A till charge shows the typed figure to the shop and to the payer

The shop operator types the till amount on `/pos`. When that amount is typed
in one currency, that exact figure is the amount of that charge in that
currency. It is stored when the charge is created. The shop and the person
who pays that charge both show that same figure for that charge. The payer
pays in bitcoin. That payment does not change the figure.

Typing 12.00 pesos stores 12.00. The shop's till shows 12.00, including the
open charge, the paid charge, and the history. The payer's payment of that
charge shows 12.00, including the confirmation and the record kept
afterwards. Neither side shows 12.01 or 11.99. The same holds when the typed
currency is the dollar, the franc, or the euro. No currency is special.

Neither side derives that figure from the sats, from the rate that turned the
typed digits into sats, from a later spot, or from a daily close. The payer's
own display currency does not replace it. A sentence that prices this charge
from the current spot, or that puts another currency under it by converting
the sats, describes code that breaks this rule.

## What may use the rate of now

What a holding is worth right now, such as the wallet balance, may use the
current spot. That is not a committed amount.

While a person is still typing, the field shows the digits they type. The
current spot may turn those digits into sats for the payment that is about to
be created. While bitcoin is still being typed, the fiat counter under the
field may use the current spot to show the preferred fiat. That counter is
not the stored amount. The peso, dollar, franc, or euro figure on that
amount, once it exists, is the figure they typed, not the sats converted back.

## Daily rates

`btc_usd_daily` and `usd_fiat_daily` are the market's daily closes. They are
not the amount of a payment. A payment does not read them to replace, fill, or
correct its own fiat figures.
