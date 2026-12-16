from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.security import create_access_token
from app.db.session import get_session_factory
from app.models.user import User, UserRole


def test_register_login_and_me_flow(client: TestClient) -> None:
    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": "Alex.Morgan@example.com",
            "full_name": "Alex Morgan",
            "password": "StrongPassword!123",
            "department": "Platform Engineering",
        },
    )
    assert reg_res.status_code == 201
    reg_data = reg_res.json()
    assert reg_data["user"]["email"] == "alex.morgan@example.com"
    assert reg_data["user"]["role"] == "employee"
    token = reg_data["access_token"]

    me_res = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me_res.status_code == 200
    assert me_res.json()["full_name"] == "Alex Morgan"

    login_res = client.post(
        "/api/v1/auth/login",
        json={
            "email": "alex.morgan@example.com",
            "password": "StrongPassword!123",
        },
    )
    assert login_res.status_code == 200
    assert login_res.json()["token_type"] == "bearer"


def test_rbac_blocks_employee_and_allows_admin(client: TestClient) -> None:
    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": "employee@example.com",
            "full_name": "Standard Employee",
            "password": "StrongPassword!123",
        },
    )
    assert reg_res.status_code == 201
    employee_token = reg_res.json()["access_token"]

    denied = client.get(
        "/api/v1/system/admin-check",
        headers={"Authorization": f"Bearer {employee_token}"},
    )
    assert denied.status_code == 403
    assert denied.json()["error"]["code"] == "FORBIDDEN"

    # Promote user to admin in test database to verify RBAC approval path.
    session_factory = get_session_factory()
    with session_factory() as db:
        user = db.scalar(
            select(User).where(User.email == "employee@example.com")
        )
        assert user is not None
        user.role = UserRole.ADMIN
        db.commit()
        admin_token = create_access_token(subject=str(user.id), role=UserRole.ADMIN.value)

    allowed = client.get(
        "/api/v1/system/admin-check",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert allowed.status_code == 200
    assert "verified" in allowed.json()["message"]
