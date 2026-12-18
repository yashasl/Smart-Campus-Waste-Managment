#!/bin/sh
set -e

echo "Running database migrations..."
alembic upgrade head

echo "Seeding reference data..."
python scripts/seed_data.py

if [ -n "$ADMIN_EMAIL" ] && [ -n "$ADMIN_PASSWORD" ]; then
    # Exits non-zero when the admin already exists; that is fine on restarts.
    python scripts/create_admin.py --full-name "${ADMIN_FULL_NAME:-Campus Super Admin}" --email "$ADMIN_EMAIL" \
        || echo "Super Admin not created (it probably already exists)."
fi

exec "$@"
