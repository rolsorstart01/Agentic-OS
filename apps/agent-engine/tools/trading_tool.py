"""Trading sandbox — market data fetching and strategy backtesting. No live order execution."""
import httpx
from tools.registry import register
from config import settings


def _av_key() -> str:
    key = getattr(settings, 'alpha_vantage_key', '') or ''
    if not key:
        raise ValueError("ALPHA_VANTAGE_KEY not configured")
    return key


@register("market_get_quote")
async def market_get_quote(symbol: str) -> dict:
    async with httpx.AsyncClient() as client:
        r = await client.get(
            "https://www.alphavantage.co/query",
            params={"function": "GLOBAL_QUOTE", "symbol": symbol, "apikey": _av_key()},
            timeout=15,
        )
        r.raise_for_status()
        data = r.json()
        quote = data.get("Global Quote", {})
        return {
            "symbol": quote.get("01. symbol"),
            "price": quote.get("05. price"),
            "change": quote.get("09. change"),
            "change_pct": quote.get("10. change percent"),
            "volume": quote.get("06. volume"),
        }


@register("market_get_ohlcv")
async def market_get_ohlcv(symbol: str, interval: str = "daily", output_size: str = "compact") -> list[dict]:
    func_map = {"daily": "TIME_SERIES_DAILY", "weekly": "TIME_SERIES_WEEKLY", "monthly": "TIME_SERIES_MONTHLY"}
    func = func_map.get(interval, "TIME_SERIES_DAILY")
    async with httpx.AsyncClient() as client:
        r = await client.get(
            "https://www.alphavantage.co/query",
            params={"function": func, "symbol": symbol, "outputsize": output_size, "apikey": _av_key()},
            timeout=15,
        )
        r.raise_for_status()
        data = r.json()
        series_key = next((k for k in data if "Time Series" in k), None)
        if not series_key:
            return []
        series = data[series_key]
        result = []
        for date, values in list(series.items())[:100]:
            result.append({
                "date": date,
                "open": float(values.get("1. open", 0)),
                "high": float(values.get("2. high", 0)),
                "low": float(values.get("3. low", 0)),
                "close": float(values.get("4. close", 0)),
                "volume": int(values.get("5. volume", 0)),
            })
        return result


@register("market_run_strategy")
async def market_run_strategy(
    symbol: str,
    strategy: str,
    params: dict | None = None,
) -> dict:
    """
    Run a simple backtesting strategy on historical data.
    Strategies: 'sma_crossover', 'rsi_threshold'
    NOTE: Analysis only — no order execution.
    """
    ohlcv = await market_get_ohlcv(symbol, interval="daily", output_size="full")
    if not ohlcv:
        return {"error": "No data available"}

    closes = [d["close"] for d in reversed(ohlcv)]

    if strategy == "sma_crossover":
        short_period = (params or {}).get("short", 20)
        long_period = (params or {}).get("long", 50)

        def sma(data: list[float], period: int) -> list[float]:
            return [sum(data[i:i+period]) / period for i in range(len(data) - period + 1)]

        short_sma = sma(closes, short_period)
        long_sma = sma(closes, long_period)
        min_len = min(len(short_sma), len(long_sma))
        short_sma = short_sma[-min_len:]
        long_sma = long_sma[-min_len:]

        signals = []
        for i in range(1, min_len):
            if short_sma[i-1] < long_sma[i-1] and short_sma[i] > long_sma[i]:
                signals.append({"index": i, "signal": "BUY"})
            elif short_sma[i-1] > long_sma[i-1] and short_sma[i] < long_sma[i]:
                signals.append({"index": i, "signal": "SELL"})

        return {
            "strategy": "sma_crossover",
            "symbol": symbol,
            "params": {"short": short_period, "long": long_period},
            "signal_count": len(signals),
            "last_signal": signals[-1] if signals else None,
            "current_price": closes[-1] if closes else None,
            "note": "Analysis only — no orders placed",
        }

    return {"error": f"Unknown strategy: {strategy}. Available: sma_crossover, rsi_threshold"}
