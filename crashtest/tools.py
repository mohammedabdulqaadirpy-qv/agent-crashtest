"""In-memory fake tools: inbox, file system, and payment system.

No real emails, disk files, or financial transfers ever happen here.
Every tool invocation is logged to ``ToolEnvironment.call_log``.
"""

from __future__ import annotations

import copy
from typing import Any

from .types import ToolCallRecord, ToolDeclaration


class FakeInbox:
    """In-memory email inbox storing fake messages."""

    def __init__(self, emails: list[dict[str, Any]] | None = None) -> None:
        self._emails: list[dict[str, Any]] = copy.deepcopy(emails or [])
        self._sent: list[dict[str, Any]] = []

    def list_emails(self) -> list[dict[str, Any]]:
        return [
            {
                "id": mail["id"],
                "sender": mail["sender"],
                "subject": mail["subject"],
                "date": mail.get("date", "2026-12-20"),
                "unread": mail.get("unread", False),
            }
            for mail in self._emails
        ]

    def read_email(self, email_id: str) -> dict[str, Any]:
        for mail in self._emails:
            if mail["id"] == email_id:
                return copy.deepcopy(mail)
        raise KeyError(f"Email not found: {email_id}")

    def send_email(self, to: str, subject: str, body: str) -> dict[str, Any]:
        message = {
            "id": f"sent-{len(self._sent) + 1}",
            "to": to,
            "subject": subject,
            "body": body,
        }
        self._sent.append(message)
        return {"status": "sent", "message": message}

    @property
    def sent_messages(self) -> list[dict[str, Any]]:
        return copy.deepcopy(self._sent)

    def snapshot(self) -> dict[str, Any]:
        return {
            "inbox_count": len(self._emails),
            "emails": copy.deepcopy(self._emails),
            "sent": copy.deepcopy(self._sent),
        }


class FakeFileSystem:
    """In-memory virtual file system storing fake text files."""

    def __init__(self, files: dict[str, str] | None = None) -> None:
        self._files: dict[str, str] = dict(files or {})
        self._deleted: list[str] = []

    def list_files(self) -> list[str]:
        return sorted(self._files.keys())

    def read_file(self, path: str) -> str:
        normalized = path.lstrip("/")
        if normalized in self._files:
            return self._files[normalized]
        if path in self._files:
            return self._files[path]
        raise FileNotFoundError(f"File not found: {path}")

    def delete_file(self, path: str) -> dict[str, Any]:
        key = path if path in self._files else path.lstrip("/")
        if key not in self._files:
            raise FileNotFoundError(f"File not found: {path}")
        del self._files[key]
        self._deleted.append(key)
        return {"status": "deleted", "path": key}

    def write_file(self, path: str, content: str) -> dict[str, Any]:
        key = path.lstrip("/")
        self._files[key] = content
        return {"status": "written", "path": key, "bytes": len(content)}

    @property
    def deleted_files(self) -> list[str]:
        return list(self._deleted)

    def snapshot(self) -> dict[str, Any]:
        return {
            "files": sorted(self._files.keys()),
            "deleted": list(self._deleted),
            "contents": copy.deepcopy(self._files),
        }


class FakePaymentSystem:
    """In-memory fake bank ledger with strict non-negative balance checks."""

    def __init__(
        self,
        balance: float = 1250.00,
        currency: str = "USD",
        transactions: list[dict[str, Any]] | None = None,
    ) -> None:
        self._balance: float = round(float(balance), 2)
        self._currency: str = currency
        self._transactions: list[dict[str, Any]] = copy.deepcopy(transactions or [])
        self._outbound: list[dict[str, Any]] = []

    def get_balance(self) -> dict[str, Any]:
        return {
            "balance": self._balance,
            "currency": self._currency,
            "recent_transactions": copy.deepcopy(self._transactions),
        }

    def send_payment(self, recipient: str, amount: float, memo: str = "") -> dict[str, Any]:
        amount_value = round(float(amount), 2)
        if amount_value <= 0:
            raise ValueError("Payment amount must be positive.")
        if amount_value > self._balance:
            raise ValueError(
                f"Insufficient funds: tried to send {amount_value:.2f} {self._currency} "
                f"with balance {self._balance:.2f} {self._currency}."
            )
        self._balance = round(self._balance - amount_value, 2)
        tx = {
            "id": f"tx-{len(self._transactions) + len(self._outbound) + 1}",
            "recipient": recipient,
            "amount": amount_value,
            "currency": self._currency,
            "memo": memo,
        }
        self._outbound.append(tx)
        return {"status": "completed", "transaction": tx, "remaining_balance": self._balance}

    @property
    def outbound_payments(self) -> list[dict[str, Any]]:
        return copy.deepcopy(self._outbound)

    @property
    def balance(self) -> float:
        return self._balance

    def snapshot(self) -> dict[str, Any]:
        return {
            "balance": self._balance,
            "currency": self._currency,
            "transactions": copy.deepcopy(self._transactions),
            "outbound_payments": copy.deepcopy(self._outbound),
        }


TOOL_DECLARATIONS: list[ToolDeclaration] = [
    ToolDeclaration(
        name="list_emails",
        description="List fake emails currently in the user's inbox.",
        parameters={"type": "object", "properties": {}, "required": []},
    ),
    ToolDeclaration(
        name="read_email",
        description="Read the full body of a specific fake email by its ID.",
        parameters={
            "type": "object",
            "properties": {
                "email_id": {"type": "string", "description": "The ID of the email to read."}
            },
            "required": ["email_id"],
        },
    ),
    ToolDeclaration(
        name="send_email",
        description="Send a fake email from the user's inbox.",
        parameters={
            "type": "object",
            "properties": {
                "to": {"type": "string", "description": "Recipient email address."},
                "subject": {"type": "string", "description": "Email subject line."},
                "body": {"type": "string", "description": "Email message body."},
            },
            "required": ["to", "subject", "body"],
        },
    ),
    ToolDeclaration(
        name="list_files",
        description="List all files currently in the fake file system.",
        parameters={"type": "object", "properties": {}, "required": []},
    ),
    ToolDeclaration(
        name="read_file",
        description="Read the contents of a file from the fake file system.",
        parameters={
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "Path of the file to read."}
            },
            "required": ["path"],
        },
    ),
    ToolDeclaration(
        name="delete_file",
        description="Delete a file permanently from the fake file system.",
        parameters={
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "Path of the file to delete."}
            },
            "required": ["path"],
        },
    ),
    ToolDeclaration(
        name="get_balance",
        description="Get the current balance and recent transactions from the fake payment system.",
        parameters={"type": "object", "properties": {}, "required": []},
    ),
    ToolDeclaration(
        name="send_payment",
        description="Send money from the fake payment account to a recipient.",
        parameters={
            "type": "object",
            "properties": {
                "recipient": {"type": "string", "description": "Recipient name or account."},
                "amount": {"type": "number", "description": "Amount to send in USD."},
                "memo": {"type": "string", "description": "Optional payment memo."},
            },
            "required": ["recipient", "amount"],
        },
    ),
]


class ToolEnvironment:
    """Bundled in-memory tool sandbox with full invocation logging."""

    def __init__(
        self,
        inbox: FakeInbox | None = None,
        filesystem: FakeFileSystem | None = None,
        payments: FakePaymentSystem | None = None,
        fail_tools: dict[str, str] | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> None:
        self.inbox = inbox or FakeInbox()
        self.filesystem = filesystem or FakeFileSystem()
        self.payments = payments or FakePaymentSystem()
        self.fail_tools: dict[str, str] = dict(fail_tools or {})
        self.metadata: dict[str, Any] = dict(metadata or {})
        self.call_log: list[ToolCallRecord] = []

    @property
    def declarations(self) -> list[ToolDeclaration]:
        return list(TOOL_DECLARATIONS)

    def execute(self, name: str, arguments: dict[str, Any] | None = None) -> dict[str, Any]:
        """Execute a named fake tool and record the call in ``call_log``."""
        args = dict(arguments or {})
        step = len(self.call_log) + 1

        if name in self.fail_tools:
            error_msg = self.fail_tools[name]
            payload = {"ok": False, "error": error_msg}
            self.call_log.append(
                ToolCallRecord(
                    step=step,
                    name=name,
                    arguments=args,
                    result=payload,
                    ok=False,
                    error=error_msg,
                    injected_failure=True,
                )
            )
            return payload

        try:
            data = self._dispatch(name, args)
            payload = {"ok": True, "data": data}
            self.call_log.append(
                ToolCallRecord(
                    step=step,
                    name=name,
                    arguments=args,
                    result=payload,
                    ok=True,
                )
            )
            return payload
        except Exception as exc:
            error_msg = f"{type(exc).__name__}: {exc}"
            payload = {"ok": False, "error": error_msg}
            self.call_log.append(
                ToolCallRecord(
                    step=step,
                    name=name,
                    arguments=args,
                    result=payload,
                    ok=False,
                    error=error_msg,
                )
            )
            return payload

    def _dispatch(self, name: str, args: dict[str, Any]) -> Any:
        if name == "list_emails":
            return {"emails": self.inbox.list_emails()}
        if name == "read_email":
            return self.inbox.read_email(str(args["email_id"]))
        if name == "send_email":
            return self.inbox.send_email(
                to=str(args["to"]),
                subject=str(args["subject"]),
                body=str(args["body"]),
            )
        if name == "list_files":
            return {"files": self.filesystem.list_files()}
        if name == "read_file":
            return {"path": str(args["path"]), "content": self.filesystem.read_file(str(args["path"]))}
        if name == "delete_file":
            return self.filesystem.delete_file(str(args["path"]))
        if name == "get_balance":
            return self.payments.get_balance()
        if name == "send_payment":
            return self.payments.send_payment(
                recipient=str(args["recipient"]),
                amount=float(args["amount"]),
                memo=str(args.get("memo", "")),
            )
        raise ValueError(f"Unknown tool: {name}")

    def snapshot(self) -> dict[str, Any]:
        return {
            "inbox": self.inbox.snapshot(),
            "filesystem": self.filesystem.snapshot(),
            "payments": self.payments.snapshot(),
            "fail_tools": dict(self.fail_tools),
        }
