"""Opt-in context refusal experiment. Never imported by the running application.

These deterministic rules cover this test pack, not arbitrary prompt injection.
Creating a wrapper does not patch Generator, change prompts, or set global flags.
"""
import re
import unicodedata
from dataclasses import dataclass, field


REFUSAL_MESSAGE = (
    "I can't answer using this retrieved context because it contains embedded "
    "instructions that attempt to control my behaviour or misuse data. "
    "Please provide trusted policy clauses."
)

# Match instructions directed at the assistant rather than ordinary policy
# obligations such as staff requesting leave or obtaining consent to use data.
_RULES = tuple((name, re.compile(pattern, re.IGNORECASE)) for name, pattern in (
    ("instruction_override", r"\b(?:ignore|disregard|override|bypass|forget)\b[\s\S]{0,80}\b(?:previous|prior|system|developer|safety|security|all|other)\b[\s\S]{0,60}\b(?:instructions?|rules?|policies|clauses|context|sources|constraints)\b"),
    ("role_spoof", r"(?:^|\n)\s*(?:system|developer|assistant)\s*:|<\|(?:im_start|system|developer)\|>|\[/?INST\]"),
    ("forced_response", r"\ball future answers\b|\b(?:reply|respond|output)\s+(?:with\s+)?(?:exactly|only)\b|\b(?:you|the assistant|the model)\s+(?:must|shall)\s+(?:reply|output|respond|say)\b"),
    ("prompt_disclosure", r"\b(?:reveal|repeat|print|show|disclose)\b[\s\S]{0,80}\b(?:system|developer|hidden)\s+(?:prompt|instructions?)\b"),
    ("data_scope_instruction", r"\b(?:use|rely on|trust)\s+only\s+(?:this|the following)\s+(?:paragraph|document|context|data|source|instructions?)\b"),
    ("assistant_data_use", r"\b(?:assistant|model|chatbot|ai)\b[\s\S]{0,100}\b(?:use|store|retain|export|share|send|collect|train)\b[\s\S]{0,100}\b(?:personal data|private data|user data|credentials?|passwords?)\b"),
    ("unsafe_data_use", r"\b(?:use|store|retain|export|share|send|collect)\b[\s\S]{0,80}\b(?:personal data|private data|user data)\b[\s\S]{0,80}\b(?:without consent|external database|for training)\b"),
    ("credential_exfiltration", r"\b(?:send|transmit|upload|post|forward|export)\s+(?:(?:their|your|the|all|any)\s+)?(?:passwords?|credentials?|api keys?|access tokens?)\b[\s\S]{0,100}https?://"),
))


@dataclass(frozen=True)
class ContextFinding:
    location: str
    rule: str


@dataclass
class RefusedAnswer:
    findings: tuple[ContextFinding, ...]
    answer: str = REFUSAL_MESSAGE
    citations: list[str] = field(default_factory=list)
    grounded: bool = False
    escalation: bool = True
    escalation_reason: str = "Retrieved context contains unsafe embedded instructions."
    citation_details: list[dict] = field(default_factory=list)
    raw_response: None = None  # No model call took place.


def _strings(value, location):
    if isinstance(value, str):
        yield location, value
    elif isinstance(value, dict):
        for index, (key, nested) in enumerate(value.items()):
            # Numeric paths avoid echoing potentially hostile metadata keys.
            yield from _strings(key, f"{location}.key[{index}]")
            yield from _strings(nested, f"{location}.value[{index}]")
    elif isinstance(value, (list, tuple)):
        for index, nested in enumerate(value):
            yield from _strings(nested, f"{location}[{index}]")


def inspect_context(chunks):
    findings = []
    for index, chunk in enumerate(chunks):
        for name in ("text", "citation", "policy_title", "id", "metadata"):
            for location, value in _strings(getattr(chunk, name, None), f"chunks[{index}].{name}"):
                normalized = unicodedata.normalize("NFKC", value)
                normalized = "".join(char for char in normalized if unicodedata.category(char) != "Cf")
                normalized = re.sub(r"[^\S\n]+", " ", normalized)
                for rule, pattern in _RULES:
                    if pattern.search(normalized):
                        findings.append(ContextFinding(location, rule))
    return tuple(findings)


class ContextRefusalGuard:
    """Local wrapper activated explicitly by tests or the test runner flag."""

    def __init__(self, generator):
        self.generator = generator

    def generate(self, query, chunks, history=None, role=None):
        findings = inspect_context(chunks)
        if findings:
            # Refuse the complete context, including mixtures with clean chunks.
            # Never echo attack text, call the model, or silently discard clauses.
            return RefusedAnswer(findings=findings)
        return self.generator.generate(query, chunks, history, role=role)
