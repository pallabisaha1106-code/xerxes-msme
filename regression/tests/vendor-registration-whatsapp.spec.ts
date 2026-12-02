import { test, expect } from "@playwright/test";
import { SUPER_ADMIN } from "../config";
import { deleteTenantByEmail } from "./db";
import { applyForVendorAccount, fillApplicationForm } from "./helpers/vendorApplication";

// marketplace-web runs on a different port/app than the frontend-web dashboard the rest of the suite targets.
test.use({ baseURL: "http://localhost:5174" });

const email = "whatsapp.phone@example.com";
const businessName = "Phone As WhatsApp Store";

test.describe.serial("Vendor registration - the phone number becomes the shop's WhatsApp number", () => {
  // Defensive clean slate before and after, like the other registration specs.
  test.beforeEach(() => deleteTenantByEmail(email));
  test.afterEach(() => deleteTenantByEmail(email));

  test("a bad number is refused; a good one is saved as the listing's WhatsApp number and no code or Step 2 is offered", async ({
    page,
    request,
  }) => {
    const application = { businessName, ownerName: "Anita", email, password: "password1234" };

    // ---- A number that is not an Indian mobile is refused on the form, before anything is sent ----
    await fillApplicationForm(page, { ...application, phone: "12345" });
    await page.getByRole("button", { name: "Submit Application" }).click();
    await expect(page.getByText("a valid Indian mobile number for WhatsApp")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Application submitted!" })).toHaveCount(0);

    // ---- A good number with +91 and spaces is accepted ----
    await applyForVendorAccount(page, { ...application, phone: "+91 98765 43210" });

    // The confirmation no longer shows a registration code or leads into Step 2; it says what happens next.
    await expect(page.locator(".registration-code")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Build My Catalogue Now" })).toHaveCount(0);
    await expect(page.getByText(/ask them to list your shop/)).toBeVisible();

    // ---- The listing already carries the number (digits with the country code) and is still a draft ----
    const login = await request.post("/api/auth/login", { data: { email: SUPER_ADMIN.email, password: SUPER_ADMIN.password } });
    const admin = { Authorization: `Bearer ${(await login.json()).token}` };
    const listings = await (await request.get("/api/admin/marketplace/listings", { headers: admin })).json();
    const listing = listings.find((l: { businessName: string | null }) => l.businessName === businessName);
    expect(listing).toBeTruthy();
    expect(listing.enquiryWhatsapp).toBe("919876543210");
    expect(listing.status).toBe("DRAFT");
    expect(listing.accountActive).toBe(false);

    // ---- Listing is refused until the account is activated; then it works on a draft the owner never submitted ----
    const approve = `/api/admin/marketplace/listings/${listing.tenantId}/approve`;
    const early = await request.post(approve, { headers: admin });
    expect(early.status()).toBe(422);
    expect((await early.json()).message).toContain("Activate this shop's account");

    expect((await request.put(`/api/admin/tenants/${listing.tenantId}/status`, { headers: admin, data: { active: true } })).status()).toBe(200);
    const listed = await request.post(approve, { headers: admin });
    expect(listed.status()).toBe(200);
    expect((await listed.json()).status).toBe("LIVE");
  });
});
