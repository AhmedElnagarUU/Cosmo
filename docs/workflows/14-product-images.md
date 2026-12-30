# Product images

## Goal

Every product can have one photo. Pharmacies see it in the catalog, so they recognise the pack at a glance and order the right thing. Employees see it in the product list and on the product page.

**Status: BUILT and tested. Waiting for the project owner to try it.**

## Why

The product fields already list an optional image that customers see ([Product fields](10-product-fields.md)), and the database has kept a place for it since phase 2. Two products from the same brand often have similar names ("Panadol" and "Panadol Extra"). A photo of the pack stops wrong orders, and it makes the catalog feel like a real shop.

## What a person can do at the end

- The owner or the stock manager opens a product, taps "Add photo", and chooses a picture or takes one with the phone camera.
- They see the photo at once. They can replace it or remove it.
- Pharmacies see a small photo next to every product in the catalog, and a larger one on the product page.
- The product list for employees shows the small photo too.
- A product without a photo shows a neutral placeholder. Nothing else changes.

## How an upload works

```mermaid
sequenceDiagram
    participant P as Owner or stock manager
    participant W as Website
    participant A as Backend
    participant R as Cloudflare R2
    P->>W: Choose or take a photo
    W->>W: Refuse at once if over 10 MB or not JPEG, PNG, WebP
    W->>A: PUT /products/{id}/image (the file)
    A->>A: Check boxes and that the product is this wholesaler's
    A->>A: Open the file as an image. Not a real image: refuse
    A->>A: Re-save as WebP: 1200 px and 320 px, metadata removed
    A->>R: Save both files under new random names
    A->>A: Point the product at the new files, in one transaction
    A->>R: Delete the old files, if there were any
    A-->>W: The product, with its new image addresses
```

The browser never talks to R2 to save a file. Every file passes through the backend, so it is always checked and re-saved (security rule, [Security](../technical/04-security.md) section 4).

## Where images live

| Environment | Where | Address the browser uses |
|---|---|---|
| Local and automatic tests | A folder on the computer (`apps/api/uploads`) | `/api/v1/media/...`, served by the backend |
| Staging and production | Cloudflare R2, one bucket per environment | The bucket's public address, for example `https://images.example.com/...` |

The backend chooses with one setting, `STORAGE_DRIVER` (`local` or `r2`). Nothing else in the code knows which one is used.

Each file is saved as `{wholesaler}/products/{product}/{random}.webp` and `{random}-thumb.webp`. The random part is new on every upload, so a browser never shows an old photo from its cache, and a name cannot be guessed.

## Decisions for this phase

| ID | Decision |
|---|---|
| C-104 | Product images are stored in Cloudflare R2 (project owner, 2026-12-10) |
| A-34 | One photo per product. More photos per product can come later |
| A-35 | Only the owner and the stock manager add, replace, or remove a photo, the same people who edit products (C-64) |
| A-36 | Every photo is re-saved as WebP in two sizes, 1200 px and 320 px on the longest side, with all metadata removed (location, camera). The original file is not kept |
| A-37 | Photos are served from a public R2 address with random file names. Product photos are not secret: customers of the wholesaler see them anyway |
| A-38 | Replacing or removing a photo deletes the old files from R2. If the delete fails, the product still changes, and the old files are only left behind |

## What is built

1. A storage part in the backend with three drivers: local folder, R2, and any other S3 service (`apps/api/src/core/storage.ts`)
2. Image checks and re-saving with `sharp` (`apps/api/src/modules/catalog/images.service.ts`)
3. `PUT /products/{id}/image` and `DELETE /products/{id}/image`
4. `imageUrl` and `thumbUrl` on every product the API returns
5. Photo box on the product page: add, replace, remove
6. Small photos in the product list and the catalog
7. An entry in the activity log for every change of photo

## Setting up R2 (once per environment)

1. In Cloudflare, create a bucket, for example `cosmo-images-production`.
2. In the bucket's settings, connect a custom domain (for example `images.cosmo.example`), or turn on the public `r2.dev` address for testing only.
3. Create an R2 API token with "Object Read & Write" on that bucket only.
4. Give the backend these settings:

| Setting | Example |
|---|---|
| `STORAGE_DRIVER` | `r2` |
| `R2_ACCOUNT_ID` | Your Cloudflare account ID |
| `R2_ACCESS_KEY_ID` | From the API token |
| `R2_SECRET_ACCESS_KEY` | From the API token. Keep it secret: never in the code or in Git |
| `R2_BUCKET` | `cosmo-images-production` |
| `R2_PUBLIC_URL` | `https://images.cosmo.example` |

## Using Supabase Storage or another S3 service instead

1. Create a **public** bucket, for example `cosmo-images`. Keep only product photos in it.
2. In the Storage settings, turn on the S3 protocol connection and create an access key.
3. Give the backend these settings:

| Setting | Example |
|---|---|
| `STORAGE_DRIVER` | `s3` |
| `S3_ENDPOINT` | `https://PROJECT_REF.storage.supabase.co/storage/v1/s3` |
| `S3_REGION` | `eu-west-1` |
| `S3_ACCESS_KEY_ID` | From the access key |
| `S3_SECRET_ACCESS_KEY` | From the access key. Keep it secret: never in the code or in Git |
| `S3_BUCKET` | `cosmo-images` |
| `S3_PUBLIC_URL` | `https://PROJECT_REF.supabase.co/storage/v1/object/public/cosmo-images` |

## Not in this phase (future)

- More than one photo per product
- Images from a link column in the product import ([Product import and export](12-product-import-and-export.md))
- Cropping or rotating inside the app
- Photos for brands, categories, or customers

## Done when

- A photo from a phone camera (up to 10 MB) appears in the catalog within a few seconds.
- A file that is not an image, or is too big, is refused with a clear message, and nothing is saved.
- A sales employee or a customer cannot change a photo, and no one can change another wholesaler's product.
- The catalog stays fast on a weak phone connection: lists load only the 320 px photos.
- The project owner has tried it and approved.
