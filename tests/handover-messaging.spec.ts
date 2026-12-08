import { test, expect } from "@playwright/test";

test.describe("Messagerie Transactionnelle & Protocole de Remise Sécurisée 2 Temps", () => {
  test("Flux complet : négociation, séquestre, remise départ (rôles + scellé STEB + anti-bruteforce) et livraison finale", async ({
    page,
  }) => {
    await page.goto("/#bagandgo", { waitUntil: "networkidle" });

    // Open a request card ("Voir" button on first card)
    const viewBtn = page.locator("a:has-text('Voir'), button:has-text('Voir')").first();
    await expect(viewBtn).toBeVisible();
    await viewBtn.click();

    // Start conversation from RequestDetails
    const contactBtn = page
      .locator("button:has-text('Poser une question'), button:has-text('Proposer')")
      .first();
    await expect(contactBtn).toBeVisible();
    await contactBtn.click();

    // Verify we landed in #messages with compact slim action bar and on-demand Details & Options
    await expect(page).toHaveURL(/#messages/);
    const detailsBtn = page.locator("button[aria-label='Afficher les détails de la mission']");
    await expect(detailsBtn).toBeVisible();
    await detailsBtn.click();
    await expect(page.locator("text=1. Accord")).toBeVisible();
    await expect(page.locator("text=2. Séquestre")).toBeVisible();
    await expect(page.locator("text=3. Dépôt QR/Photo")).toBeVisible();
    await expect(page.locator("text=4. Livraison PIN")).toBeVisible();

    // Collapse details again to keep message feed clear
    await page.locator("button[aria-label='Masquer les détails de la mission']").click();

    // Verify Options popover opens and dismisses cleanly
    await page.locator("button[aria-label='Options de la conversation']").click();
    await expect(page.locator("[role='menuitem']:has-text('Suivi & documents')")).toBeVisible();
    await expect(page.locator("[role='menuitem']:has-text('Signaler un retard de trajet')")).toBeVisible();
    await page.keyboard.press("Escape");

    // Send a quick message
    const composer = page.locator("input[placeholder='Votre message…']");
    await composer.fill("Bonjour, disponible demain à CDG Terminal 2 !");
    await page.locator("button[aria-label='Envoyer le message']").click();
    await expect(page.locator("[role='log']").getByText("Bonjour, disponible demain à CDG Terminal 2 !")).toBeVisible();

    // Make an offer -> persisted offer + system card
    await page.locator("button:has-text('Faire une offre')").click();
    await page.locator("input[aria-label=\"Montant de l'offre en euros\"]").fill("65");
    await page.locator("button:has-text('Valider')").first().click();
    await expect(page.locator("[role='log']").getByText("65 €").first()).toBeVisible();

    // Secure escrow
    await page.locator("button:has-text('Séquestrer les fonds')").click();
    await expect(page.locator("button:has-text('Organiser la remise 1/2 (QR & Photo)')")).toBeVisible();

    // --- PHASE 1: PICKUP HANDOVER ---
    await page.locator("button:has-text('Organiser la remise 1/2 (QR & Photo)')").click();
    await expect(page.locator("text=Protocole de remise sécurisée")).toBeVisible();

    // Expéditeur view: PIN masked by default -> reveal to capture test pickup PIN
    await page.locator("button:has-text('Expéditeur (je présente le code)')").click();
    await expect(page.locator("text=••••")).toBeVisible();
    await page.locator("button:has-text('Afficher le code PIN')").click();
    const pickupPinText = await page.locator("div.font-mono.text-3xl").innerText();
    const pickupPin = pickupPinText.replace(/\D/g, "");
    expect(pickupPin).toMatch(/^\d{4}$/);

    // Voyageur view: PIN is NOT shown; must complete physical checklist & seal
    await page.locator("button:has-text('Voyageur (je contrôle & valide)')").click();
    await expect(page.locator("text=Contrôle physique obligatoire")).toBeVisible();

    // Switch to PIN tab
    await page.locator("button[role='tab']:has-text('Saisir le code PIN (4 chiffres)')").click();

    // Check all 3 departure checklist boxes
    await page.locator("label:has-text('Identité de l’expéditeur vérifiée') input").check();
    await page.locator("label:has-text('Contenu ouvert inspecté, aucun objet interdit') input").check();
    await page.locator("label:has-text('Emballage fermé et scellé STEB apposé') input").check();

    // Suggest STEB seal number and read it
    await page.locator("button:has-text('Suggérer')").click();
    const sealInput = page.locator("#steb-seal-input");
    const sealCode = (await sealInput.inputValue()).trim();
    expect(sealCode).toMatch(/^STEB-/);

    // Wrong PIN attempt -> anti-bruteforce counter shows 4/5
    const wrongPin = pickupPin === "0000" ? "1111" : "0000";
    const pinField = page.locator("input[placeholder='0000']");
    await pinField.fill(wrongPin);
    await page.locator("button[type='submit']:has-text('Valider la prise en charge')").click();
    await expect(page.locator("text=Tentatives restantes : 4/5").first()).toBeVisible();

    // Correct pickup PIN -> advances to collected
    await pinField.fill(pickupPin);
    await page.locator("button[type='submit']:has-text('Valider la prise en charge')").click();
    await expect(page.locator("text=Prise en charge confirmée.")).toBeVisible();

    // Close modal or verify chat advanced to delivery stage (remise 2/2)
    await page.keyboard.press("Escape");
    await expect(page.locator("button:has-text('Confirmer la livraison (PIN / QR)')")).toBeVisible();

    // --- PHASE 2: DELIVERY HANDOVER ---
    await page.locator("button:has-text('Confirmer la livraison (PIN / QR)')").click();
    await page.locator("button:has-text('Expéditeur (je présente le code)')").click();
    await page.locator("button:has-text('Afficher le code PIN')").click();
    const deliveryPinText = await page.locator("div.font-mono.text-3xl").innerText();
    const deliveryPin = deliveryPinText.replace(/\D/g, "");
    expect(deliveryPin).toMatch(/^\d{4}$/);

    // Switch to Voyageur view for delivery
    await page.locator("button:has-text('Voyageur (je contrôle & valide)')").click();
    await page.locator("button[role='tab']:has-text('Saisir le code PIN (4 chiffres)')").click();

    await page.locator("label:has-text('Scellé STEB intact vérifié') input").check();
    await page.locator("label:has-text('Colis remis en main propre au destinataire') input").check();

    // Mismatched STEB seal triggers security alert
    await page.locator("#steb-seal-input").fill("STEB-0000");
    await expect(page.locator("text=Alerte sécurité : ce scellé ne correspond pas")).toBeVisible();

    // Matching STEB seal + valid delivery PIN -> mission delivered!
    await page.locator("#steb-seal-input").fill(sealCode);
    await page.locator("input[placeholder='0000']").fill(deliveryPin);
    await page.locator("button[type='submit']:has-text('Valider la livraison')").click();
    await expect(page.locator("text=Article remis, merci !")).toBeVisible();
  });
});
