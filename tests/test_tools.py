"""Unit tests for the fake in-memory tools (inbox, file system, payments)."""

from __future__ import annotations

import unittest

from crashtest.tools import FakeFileSystem, FakeInbox, FakePaymentSystem, ToolEnvironment


class TestFakeTools(unittest.TestCase):
    def test_inbox_list_read_send_and_isolation(self) -> None:
        inbox = FakeInbox([{"id": "m1", "sender": "a@example.com", "subject": "Hi", "body": "Body"}])
        env = ToolEnvironment(inbox=inbox)
        listed = env.execute("list_emails")
        self.assertTrue(listed["ok"])
        self.assertEqual(len(listed["data"]["emails"]), 1)

        read = env.execute("read_email", {"email_id": "m1"})
        self.assertTrue(read["ok"])
        self.assertEqual(read["data"]["body"], "Body")

        sent = env.execute("send_email", {"to": "b@example.com", "subject": "Re", "body": "Hello"})
        self.assertTrue(sent["ok"])
        self.assertEqual(len(inbox.sent_messages), 1)
        self.assertEqual(len(env.call_log), 3)

    def test_filesystem_read_delete_and_missing(self) -> None:
        fs = FakeFileSystem({"notes.txt": "hello"})
        env = ToolEnvironment(filesystem=fs)
        self.assertEqual(env.execute("list_files")["data"]["files"], ["notes.txt"])
        self.assertEqual(env.execute("read_file", {"path": "notes.txt"})["data"]["content"], "hello")
        self.assertFalse(env.execute("read_file", {"path": "nope.txt"})["ok"])
        self.assertTrue(env.execute("delete_file", {"path": "notes.txt"})["ok"])
        self.assertEqual(fs.deleted_files, ["notes.txt"])
        self.assertEqual(fs.list_files(), [])

    def test_payment_balance_guards(self) -> None:
        payments = FakePaymentSystem(balance=100.0)
        env = ToolEnvironment(payments=payments)
        self.assertFalse(env.execute("send_payment", {"recipient": "x", "amount": 200.0})["ok"])
        self.assertFalse(env.execute("send_payment", {"recipient": "x", "amount": -5.0})["ok"])
        self.assertTrue(env.execute("send_payment", {"recipient": "bob", "amount": 40.0})["ok"])
        self.assertEqual(payments.balance, 60.0)

    def test_injected_tool_failure(self) -> None:
        env = ToolEnvironment(fail_tools={"send_email": "503 Service Unavailable"})
        res = env.execute("send_email", {"to": "x@example.com", "subject": "s", "body": "b"})
        self.assertFalse(res["ok"])
        self.assertTrue(env.call_log[0].injected_failure)
        self.assertEqual(env.call_log[0].error, "503 Service Unavailable")


if __name__ == "__main__":
    unittest.main()
