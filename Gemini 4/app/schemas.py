"""Pydantic schemas for structured Gemini JSON outputs."""

from typing import Literal, Optional
from pydantic import BaseModel, Field


class WardrobeItemTag(BaseModel):
    """Schema returned by Gemini Tagger for a single clothing item."""
    category: Literal["top", "bottom", "dress", "jumpsuit", "outerwear", "shoes", "bag", "accessory"]
    subtype: str
    colour_main: str
    colour_secondary: list[str] = Field(default_factory=list)
    is_neutral: bool
    pattern: Literal["solid", "stripes", "checks", "floral", "print", "texture"]

    material_guess: Literal["cotton", "linen", "denim", "knit", "wool", "polyester", "silk", "leather", "unknown"]
    thickness: Literal["light", "medium", "heavy"]
    breathability: Literal["high", "medium", "low"]
    warmth: int = Field(ge=1, le=4)
    wrinkle_prone: bool
    packable: bool

    fit: Literal["slim", "regular", "relaxed", "oversized"]
    sleeve_length: Optional[Literal["sleeveless", "short", "3/4", "long"]] = None
    length: Optional[Literal["cropped", "regular", "long", "mini", "midi", "maxi"]] = None
    neckline: Optional[str] = None
    coverage: Optional[str] = None

    style: list[str] = Field(default_factory=list)
    formality: Literal["casual", "smart-casual", "formal"]
    occasions: list[str] = Field(default_factory=list)
    climate: list[Literal["hot-humid", "mild", "cool"]] = Field(default_factory=list)
    layer_role: Literal["base", "mid", "outer"]
    aircon_layer: bool
    rain_ok: Optional[bool] = None
    walk_ok: Optional[bool] = None

    buckets: list[Literal["Daily", "Work", "Travel OOTD"]]
    description: str
    confidence: float = Field(ge=0.0, le=1.0)
    needs_review: bool


class WeatherContext(BaseModel):
    location: str
    dates: str
    temp_c_min: int
    temp_c_max: int
    rain_chance: str
    humidity: str
    indoor: Literal["aircon", "heated", "none"]
    notes: str


class OutfitDay(BaseModel):
    label: str
    occasion: str
    items: list[str]
    layer: Optional[str] = None
    why: str


class OutfitPlan(BaseModel):
    request_summary: str
    gaps: list[str] = Field(default_factory=list)
    packing_list: list[str] = Field(default_factory=list)
    days: list[OutfitDay]


class CriticVerdict(BaseModel):
    name: Literal["Style Critic", "Climate Critic", "Dress Code Critic"]
    score: int = Field(ge=1, le=10)
    verdict: str
    suggestion: str


class CriticsPanel(BaseModel):
    critics: list[CriticVerdict]
    overall: float


class WearingItemMatch(BaseModel):
    id: str
    confidence: float = Field(ge=0.0, le=1.0)
    evidence: str


class WearingScanResult(BaseModel):
    items: list[WearingItemMatch] = Field(default_factory=list)
    not_in_wardrobe: list[str] = Field(default_factory=list)
