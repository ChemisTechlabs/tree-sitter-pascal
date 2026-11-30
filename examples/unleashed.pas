{$mode unleashed}
unit UnleashedDemo;

interface

uses
  SysUtils;

type
  TPoint = record
    x, y: Integer;
  end;

  TShape = record
    embed TPoint;
    name: string;
  end;

  TColor = (clRed, clGreen, clBlue);

  TFlags = bitpacked record
    a: 1;
    b: 3;
    c: 4;
  end;

  TCallback = reference to procedure(const s: string);

procedure ProcessItems(items: array of Integer);
function MatchDemo(x: Integer): string;

implementation

var
  counter: Integer;

procedure ProcessItems(items: array of Integer);
static
  total: Int128 = 0;
var
  i: Integer;
begin
  for parallel default var i := Low(items) to High(items) step 1 chunk 4 do
  begin
    total += items[i];
  end;

  for i in items do
    WriteLn(i);

  var s := $'Count: {counter}';
  WriteLn(s);
end;

function MatchDemo(x: Integer): string;
begin
  Result := match x of
    0: 'zero';
    otherwise: 'big';
  end;

  match x of
    1, 2, 3: WriteLn('few');
    _: WriteLn('many');
  end;
end;

initialization
  counter := 0;
  defer
    WriteLn('cleanup');

finalization
end.
