"""
End-to-End Test for Teacher Management & Exam Isolation via Supabase Auth
"""

import pytest
from fastapi.testclient import TestClient
import os
import sys
import uuid

# Ensure root directory is in sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from backend.main import app

client = TestClient(app)


def test_teacher_auth_and_exam_isolation():
    # 1. Generate unique teacher codes
    t1_code = f"gv_test_{uuid.uuid4().hex[:6]}"
    t2_code = f"gv_test_{uuid.uuid4().hex[:6]}"
    password = "SecurePassword123"

    # Register Teacher 1
    r_reg1 = client.post("/api/grade/teachers/register", json={
        "name": "Thầy Nguyễn Văn Nam",
        "code": t1_code,
        "password": password,
        "subject": "Toán học",
        "school": "THPT Chuyên Toán",
        "classes": ["12A1", "12A2", "12A3"]
    })
    assert r_reg1.status_code == 200, f"Register T1 failed: {r_reg1.text}"
    t1_data = r_reg1.json()["teacher"]
    t1_id = t1_data["id"]
    assert t1_id is not None
    assert t1_data["name"] == "Thầy Nguyễn Văn Nam"
    assert "12A1" in t1_data["classes"]

    # Register Teacher 2
    r_reg2 = client.post("/api/grade/teachers/register", json={
        "name": "Cô Trần Thị Mai",
        "code": t2_code,
        "password": password,
        "subject": "Vật lí",
        "school": "THPT Khoa Học",
        "classes": ["11L1", "11L2"]
    })
    assert r_reg2.status_code == 200, f"Register T2 failed: {r_reg2.text}"
    t2_data = r_reg2.json()["teacher"]
    t2_id = t2_data["id"]
    assert t2_id is not None
    assert t2_id != t1_id

    # Test Duplicate Registration fails
    r_dup = client.post("/api/grade/teachers/register", json={
        "name": "Người trùng mã",
        "code": t1_code,
        "password": password,
        "subject": "Hóa",
        "classes": ["10A"]
    })
    assert r_dup.status_code == 400

    # Test Login Teacher 1: wrong password
    r_wrong = client.post("/api/grade/teachers/login", json={
        "code": t1_code,
        "password": "WrongPassword"
    })
    assert r_wrong.status_code == 401

    # Test Login Teacher 1: success
    r_login1 = client.post("/api/grade/teachers/login", json={
        "code": t1_code,
        "password": password
    })
    assert r_login1.status_code == 200
    assert r_login1.json()["teacher"]["id"] == t1_id

    # Test Update Classes for Teacher 1
    r_class = client.patch("/api/grade/teachers/classes", json={
        "teacher_id": t1_id,
        "classes": ["12A1", "12A2", "12A3", "12Tin"]
    })
    assert r_class.status_code == 200

    # Create exam for Teacher 1
    exam1_title = f"Kiểm tra 1 tiết Toán T1 - {uuid.uuid4().hex[:4]}"
    r_save1 = client.post("/api/grade/exams", json={
        "title": exam1_title,
        "sheet_type": "2025_math",
        "teacher_id": t1_id,
        "teacher_name": "Thầy Nguyễn Văn Nam",
        "config": {"maxP1": 12, "maxP2": 4, "maxP3": 6, "teacher_id": t1_id},
        "answer_keys": {"101": {"part1": {"1": "A"}}},
        "submissions": [{"sbd": "001", "class_name": "12A1"}]
    })
    assert r_save1.status_code == 200, f"Save exam 1 failed: {r_save1.text}"
    exam1_id = r_save1.json()["exam"]["id"]

    # Create exam for Teacher 2
    exam2_title = f"Khảo sát Vật lí T2 - {uuid.uuid4().hex[:4]}"
    r_save2 = client.post("/api/grade/exams", json={
        "title": exam2_title,
        "sheet_type": "2025_math",
        "teacher_id": t2_id,
        "teacher_name": "Cô Trần Thị Mai",
        "config": {"maxP1": 12, "maxP2": 4, "maxP3": 6, "teacher_id": t2_id},
        "answer_keys": {"201": {"part1": {"1": "C"}}},
        "submissions": [{"sbd": "099", "class_name": "11L1"}]
    })
    assert r_save2.status_code == 200, f"Save exam 2 failed: {r_save2.text}"
    exam2_id = r_save2.json()["exam"]["id"]

    # ISOLATION VERIFICATION:
    # Query exams for Teacher 1 -> must ONLY contain Teacher 1's exam, NEVER Teacher 2's!
    r_list1 = client.get(f"/api/grade/exams?teacher_id={t1_id}")
    assert r_list1.status_code == 200
    t1_exams = r_list1.json()["exams"]
    t1_exam_ids = [e["id"] for e in t1_exams]
    assert exam1_id in t1_exam_ids, "Teacher 1 should see Exam 1"
    assert exam2_id not in t1_exam_ids, "Teacher 1 MUST NOT see Teacher 2's exam!"

    # Query exams for Teacher 2 -> must ONLY contain Teacher 2's exam, NEVER Teacher 1's!
    r_list2 = client.get(f"/api/grade/exams?teacher_id={t2_id}")
    assert r_list2.status_code == 200
    t2_exams = r_list2.json()["exams"]
    t2_exam_ids = [e["id"] for e in t2_exams]
    assert exam2_id in t2_exam_ids, "Teacher 2 should see Exam 2"
    assert exam1_id not in t2_exam_ids, "Teacher 2 MUST NOT see Teacher 1's exam!"

    # Cleanup exams from Supabase
    client.delete(f"/api/grade/exams/{exam1_id}")
    client.delete(f"/api/grade/exams/{exam2_id}")

    # Cleanup users from Supabase Auth admin
    from backend.services.grade_manager import get_supabase_config
    import requests
    url, s_key = get_supabase_config()
    requests.delete(f"{url}/auth/v1/admin/users/{t1_id}", headers={"apikey": s_key, "Authorization": f"Bearer {s_key}"})
    requests.delete(f"{url}/auth/v1/admin/users/{t2_id}", headers={"apikey": s_key, "Authorization": f"Bearer {s_key}"})
