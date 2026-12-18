"""Seed configurable departments, buildings, areas, floors, categories and routing rules.

Run from the backend directory:
    python scripts/seed_data.py
"""
from __future__ import annotations

import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import select  # noqa: E402

from app.db.session import SessionLocal  # noqa: E402
from app.models.building import Building, CampusArea, Floor  # noqa: E402
from app.models.category import CategoryDepartmentRule, ComplaintCategory  # noqa: E402
from app.models.department import Department  # noqa: E402
from app.models.enums import Priority  # noqa: E402


DEPARTMENTS = [
    ("Housekeeping & Sanitation", "HSK", "Daily cleaning, bins, litter and wet waste"),
    ("Maintenance & Facilities", "MNT", "Repairs, plumbing, structural and general facilities"),
    ("IT & E-Waste", "ITEW", "Electronic waste and IT equipment disposal"),
    ("Cafeteria & Food Services", "CAF", "Food waste, mess and cafeteria operations"),
    ("Landscape & Grounds", "LND", "Gardens, lawns and outdoor campus grounds"),
]

BUILDINGS = [
    {
        "name": "Block A",
        "code": "A",
        "areas": [
            ("CSE", "CSE", "HSK"),
            ("ISE", "ISE", "HSK"),
            ("ECE", "ECE", "HSK"),
            ("EEE", "EEE", "HSK"),
            ("Mechanical", "MECH", "HSK"),
            ("Civil", "CIVIL", "HSK"),
            ("Other", "OTHER", None),
        ],
    },
    {
        "name": "Block B",
        "code": "B",
        "areas": [
            ("Library", "LIB", "HSK"),
            ("Auditorium", "AUD", "HSK"),
            ("Canteen", "CANT", "CAF"),
            ("Laboratories", "LAB", "HSK"),
            ("Other", "OTHER", None),
        ],
    },
    {
        "name": "PG (MBA & Research)",
        "code": "PG",
        "areas": [
            ("MBA Block", "MBA", "HSK"),
            ("Research Lab", "RES", "HSK"),
            ("Seminar Hall", "SEM", "HSK"),
            ("Other", "OTHER", None),
        ],
    },
    {
        "name": "PU",
        "code": "PU",
        "areas": [
            ("PU Building 1", "PU1", "HSK"),
            ("PU Building 2", "PU2", "HSK"),
            ("Other", "OTHER", None),
        ],
    },
    {
        "name": "Hostel",
        "code": "HST",
        "areas": [
            ("Boys Hostel", "BH", "HSK"),
            ("Girls Hostel", "GH", "HSK"),
            ("Hostel Mess", "MESS", "CAF"),
            ("Common Room", "CR", "HSK"),
            ("Other", "OTHER", None),
        ],
    },
    {
        "name": "Administrator Block",
        "code": "ADM",
        "areas": [
            ("Admin Office", "ADMIN", "HSK"),
            ("Accounts", "ACC", "HSK"),
            ("HR", "HR", "HSK"),
            ("Examination Cell", "EXAM", "HSK"),
            ("Other", "OTHER", None),
        ],
    },
    {
        "name": "Custom Location",
        "code": "CUSTOM",
        "is_custom": True,
        "areas": [],
    },
]

FLOORS = [("Ground Floor", 0), ("Floor 1", 1), ("Floor 2", 2), ("Other", 3)]

CATEGORIES = [
    ("Overflowing Bin", "Bins that are full or overflowing", "HSK", Priority.high),
    ("Littering", "Scattered litter in shared spaces", "HSK", Priority.medium),
    ("Food Waste", "Spoiled food, mess and cafeteria waste", "CAF", Priority.medium),
    ("Plastic Waste", "Plastic bottles, packaging and single-use plastic", "HSK", Priority.low),
    ("Wet Waste", "Wet or leaking organic waste", "HSK", Priority.high),
    ("E-Waste", "Electronic waste such as batteries, cables and devices", "ITEW", Priority.high),
    ("Other", "Other waste issues not covered by the categories above", None, Priority.low),
]

# (category name, department code, priority number) - lower number wins.
ROUTING_RULES = [
    ("E-Waste", "ITEW", 10),
    ("Food Waste", "CAF", 10),
    ("Wet Waste", "HSK", 10),
    ("Overflowing Bin", "HSK", 20),
    ("Littering", "HSK", 20),
    ("Plastic Waste", "HSK", 20),
]


def main() -> None:
    db = SessionLocal()
    created = {"departments": 0, "buildings": 0, "areas": 0, "floors": 0, "categories": 0, "rules": 0}
    try:
        departments: dict[str, Department] = {}
        for name, code, description in DEPARTMENTS:
            item = db.execute(select(Department).where(Department.code == code)).scalar_one_or_none()
            if item is None:
                item = Department(name=name, code=code, description=description, is_active=True)
                db.add(item)
                db.flush()
                created["departments"] += 1
            departments[code] = item

        for spec in BUILDINGS:
            building = db.execute(
                select(Building).where(Building.code == spec["code"])
            ).scalar_one_or_none()
            if building is None:
                building = Building(
                    name=spec["name"],
                    code=spec["code"],
                    is_custom=spec.get("is_custom", False),
                    is_active=True,
                )
                db.add(building)
                db.flush()
                created["buildings"] += 1

            for area_name, area_code, dept_code in spec["areas"]:
                area = db.execute(
                    select(CampusArea).where(
                        CampusArea.building_id == building.id, CampusArea.code == area_code
                    )
                ).scalar_one_or_none()
                if area is None:
                    department = departments.get(dept_code) if dept_code else None
                    area = CampusArea(
                        building_id=building.id,
                        department_id=department.id if department else None,
                        name=area_name,
                        code=area_code,
                        is_active=True,
                    )
                    db.add(area)
                    created["areas"] += 1

            if not spec.get("is_custom"):
                for floor_name, sort_order in FLOORS:
                    floor = db.execute(
                        select(Floor).where(
                            Floor.building_id == building.id, Floor.name == floor_name
                        )
                    ).scalar_one_or_none()
                    if floor is None:
                        db.add(
                            Floor(
                                building_id=building.id,
                                name=floor_name,
                                sort_order=sort_order,
                                is_active=True,
                            )
                        )
                        created["floors"] += 1

        categories: dict[str, ComplaintCategory] = {}
        for name, description, dept_code, default_priority in CATEGORIES:
            category = db.execute(
                select(ComplaintCategory).where(ComplaintCategory.name == name)
            ).scalar_one_or_none()
            if category is None:
                department = departments.get(dept_code) if dept_code else None
                category = ComplaintCategory(
                    name=name,
                    description=description,
                    default_department_id=department.id if department else None,
                    default_priority=default_priority,
                    is_active=True,
                )
                db.add(category)
                db.flush()
                created["categories"] += 1
            categories[name] = category

        for category_name, dept_code, priority in ROUTING_RULES:
            category = categories[category_name]
            department = departments[dept_code]
            rule = db.execute(
                select(CategoryDepartmentRule).where(
                    CategoryDepartmentRule.category_id == category.id,
                    CategoryDepartmentRule.department_id == department.id,
                )
            ).scalar_one_or_none()
            if rule is None:
                db.add(
                    CategoryDepartmentRule(
                        category_id=category.id,
                        department_id=department.id,
                        priority=priority,
                        is_active=True,
                    )
                )
                created["rules"] += 1

        db.commit()
        print("Seed complete:", ", ".join(f"{key}={value}" for key, value in created.items()))
        print("Next: create an admin with `python scripts/create_admin.py`.")
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    main()
