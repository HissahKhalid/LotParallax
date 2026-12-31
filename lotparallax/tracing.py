"""Future AGI tracing. Off, and harmless, until FI_API_KEY and FI_SECRET_KEY are set."""

from __future__ import annotations

import os
from contextlib import contextmanager

_tracer = None
_provider = None


class _Span:
    def __init__(self, span=None):
        self._span = span

    @property
    def trace_id(self) -> str | None:
        return format(self._span.get_span_context().trace_id, "032x") if self._span else None

    def output(self, value) -> None:
        if self._span:
            self._span.set_attribute("output.value", str(value)[:8000])

    def set(self, **attributes) -> None:
        if self._span:
            for key, value in attributes.items():
                self._span.set_attribute(key, value)


def enabled() -> bool:
    return _tracer is not None


def start(exporter=None) -> bool:
    """Register the tracer once. `exporter` lets tests capture spans locally."""
    global _tracer, _provider
    if _tracer:
        return True
    if not exporter and not (os.getenv("FI_API_KEY") and os.getenv("FI_SECRET_KEY")):
        return False
    from fi_instrumentation import FITracer, register
    from fi_instrumentation.fi_types import ProjectType
    from traceai_openai import OpenAIInstrumentor

    options = {"span_exporter": exporter, "batch": False} if exporter else {}
    _provider = register(
        project_name=os.getenv("FI_PROJECT_NAME", "lotparallax"),
        project_type=ProjectType.OBSERVE,
        verbose=False,
        **options,
    )
    OpenAIInstrumentor().instrument(tracer_provider=_provider)
    _tracer = FITracer(_provider.get_tracer("lotparallax"))
    return True


def stop() -> None:
    if _provider:
        _provider.force_flush()


@contextmanager
def span(name: str, kind: str, **attributes):
    if not _tracer:
        yield _Span()
        return
    if "input" in attributes:
        attributes["input.value"] = str(attributes.pop("input"))[:8000]
    with _tracer.start_as_current_span(name, attributes=attributes, fi_span_kind=kind.lower()) as current:
        yield _Span(current)
