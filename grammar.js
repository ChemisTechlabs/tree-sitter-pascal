// Feature flags

// Support fpc's "public name" declaration hint, e.g.
//     procedure foo; public name '_FOO';
const public_name = true;
// Support extended RTTI attributes, e.g.
//     [MyAttr(42)]
//     procedure Foo;
const rtti = true;
// Support Delphi's anonymous procedures & functions.
const lambda = true;
// Support fpc-specific features.
const fpc = true;
// Support delphi-specific features.
const delphi = true;
// Support FPC PasCocoa extensions (for objective c interopability)
const objc = true;
// Support the "Unleashed" dialect extensions.
const unleashed = true;
// Support generic types.
const templates = delphi || fpc;
// Try to support preprocessor better.
const use_pp = true;

// Helpers

const op = {
  infix: (prio, lhs, op, rhs) =>
    prec.left(
      prio,
      seq(field("lhs", lhs), field("operator", op), field("rhs", rhs)),
    ),
  prefix: (prio, operator, operand) =>
    prec.left(
      prio,
      seq(field("operator", operator), field("operand", operand)),
    ),
  postfix: (prio, operand, operator) =>
    prec.left(
      prio,
      seq(field("operand", operand), field("operator", operator)),
    ),

  args: (prio, entity, open, args, close) =>
    prec.left(
      prio,
      seq(field("entity", entity), open, field("args", args), close),
    ),
};

function delimited1(rule, delimiter = ",", precedence = 0) {
  return seq(optional(repeat1(prec(precedence, seq(rule, delimiter)))), rule);
}

function delimited(rule, delimiter = ",") {
  return optional(delimited1(rule, delimiter));
}

// Preprocessor wrapper.
// This just supports a single `if[def] ... [else[if] ...]* endif` right now.
// It is inteded for code like this:
//
//   procedure foo;
//   {$ifdef bla}
//   var i: integer;
//   begin
//     inc(i);
//   end;
//   {$else}
//   var j: integer;
//   begin
//     dec(j);
//   end;
//   {$endif}
//
// If we don't handle this case explicitly, tree-sitter produces a completely
// broken AST, which severely messes up the syntax highlighting.
//
// Ideally, we would want to support nested ifdefs as well, but that will be
// more complex.
//
// A word of caution: It is tempting to sprinkle this macro in many more
// places, but unfortunately tihs results in a significant performance penalty.
// Use it sparingly! A general rule of thumb is to use it only in situations
// where otherwise a severly broken parse tree would be generated. For small
// errors that TreeSitter can recover from automatically, it is better not to
// use it.
function pp($, ...rule) {
  if (!use_pp) return seq(...rule);
  return choice(
    seq(...rule),
    seq(
      alias(/\{\$if[^}]*\}/i, $.pp),
      ...rule,
      repeat(seq(alias(/\{\$else[^}]*\}/i, $.pp), ...rule)),
      alias(/\{\$end[^}]*\}/i, $.pp),
    ),
  );
}

// tr = Trailing
// Return the trailing equivalent of a rule, aliased to the non-trailing version.
const tr = ($, rule) =>
  rule[0] === "_" ? $[`${rule}Tr`] : alias($[`${rule}Tr`], $[rule]);

function enable_if(cond, ...args) {
  return cond ? args : [];
}

// Generate rules for trailing & non-trailing statements
function statements(trailing) {
  const rn = (x) => (trailing ? `${x}Tr` : x);
  const lastStatement = ($) =>
    trailing ? optional(tr($, "_statement")) : $._statement;
  const semicolon = trailing ? [] : [";"];

  return Object.fromEntries([
    [
      rn("if"),
      ($) =>
        seq(
          $.kIf,
          field("condition", $._expr),
          $.kThen,
          field("then", lastStatement($)),
        ),
    ],

    [rn("nestedIf"), ($) => prec(1, $.if)],

    [
      rn("ifElse"),
      ($) =>
        prec.right(
          1,
          seq(
            $.kIf,
            field("condition", $._expr),
            $.kThen,
            field("then", optional(choice(tr($, "_statement"), $.if))),
            $.kElse,
            field("else", lastStatement($)),
          ),
        ),
    ],

    [
      rn("while"),
      ($) =>
        seq(
          $.kWhile,
          field("condition", $._expr),
          $.kDo,
          field("body", lastStatement($)),
        ),
    ],

    [
      rn("repeat"),
      ($) =>
        prec(
          2,
          seq(
            $.kRepeat,
            field("body", optional(tr($, "statements"))),
            $.kUntil,
            field("condition", $._expr),
            ...semicolon,
          ),
        ),
    ],

    [
      rn("for"),
      ($) =>
        seq(
          $.kFor,
          ...enable_if(
            unleashed,
            optional($.kParallel),
            optional(seq($.kDefault, $.kVar)),
          ),
          field("start", $.assignment),
          choice($.kTo, $.kDownto),
          field("end", $._expr),
          ...enable_if(
            unleashed,
            optional(seq($.kStep, field("step", $._expr))),
            optional(seq($.kChunk, field("chunk", $._expr))),
          ),
          $.kDo,
          field("body", lastStatement($)),
        ),
    ],

    [
      rn("foreach"),
      ($) =>
        seq(
          $.kFor,
          field(
            "iterator",
            choice(
              $._expr,
              ...enable_if(
                unleashed,
                // Inline var iterator: `for var v in ...` / `for var (k, v) in ...`
                seq($.kVar, choice($.identifier, $.tupleNames)),
                // Tuple unpacking without an inline var: `for (k, v) in ...`
                $.tupleNames,
              ),
            ),
          ),
          $.kIn,
          field("iterable", $._expr),
          $.kDo,
          field("body", lastStatement($)),
        ),
    ],

    ...enable_if(unleashed, [
      rn("staticDef"),
      ($) =>
        // Unleashed: inline `static`, `threadstatic` / `tstatic` variable
        // declarations, e.g. `static x: Integer := 0;` or `threadstatic n := 1;`
        seq(
          choice($.kStatic, $.kThreadstatic, $.kTstatic),
          field("name", $.identifier),
          optional(seq(":", field("type", $.typeref))),
          optional(seq(choice($.kAssign, $.kEq), field("value", $._expr))),
          ...semicolon,
        ),
    ]),

    [
      rn("exceptionHandler"),
      ($) =>
        seq(
          $.kOn,
          field("variable", optional(seq($.identifier, ":"))),
          field("exception", $.typeref),
          $.kDo,
          field("body", lastStatement($)),
        ),
    ],

    [
      rn("exceptionElse"),
      ($) => seq($.kElse, repeat($._statement), lastStatement($)),
    ],

    [
      rn("_exceptionHandlers"),
      ($) =>
        seq(
          repeat($.exceptionHandler),
          choice($.exceptionHandler, tr($, "exceptionHandler")),
          optional($.exceptionElse),
        ),
    ],

    [
      rn("try"),
      ($) =>
        prec(
          2,
          seq(
            $.kTry,
            field("try", optional(tr($, "statements"))),
            choice(
              field(
                "except",
                seq(
                  $.kExcept,
                  optional(
                    choice(tr($, "statements"), tr($, "_exceptionHandlers")),
                  ),
                ),
              ),
              field("finally", seq($.kFinally, optional(tr($, "statements")))),
            ),
            $.kEnd,
            ...semicolon,
          ),
        ),
    ],

    [
      rn("caseCase"),
      ($) => seq(field("label", $.caseLabel), field("body", lastStatement($))),
    ],

    [
      rn("case"),
      ($) =>
        prec(
          2,
          prec.dynamic(
            1,
            seq(
              $.kCase,
              $._expr,
              $.kOf,
              repeat($.caseCase),
              optional(tr($, "caseCase")),
              optional(
                seq($.kElse, optional(":"), optional(tr($, "_statements"))),
              ),
              $.kEnd,
              ...semicolon,
            ),
          ),
        ),
    ],

    [
      rn("matchCase"),
      ($) =>
        seq(
          field("pattern", $.matchPattern),
          ":",
          field("body", lastStatement($)),
        ),
    ],

    [
      rn("match"),
      ($) =>
        prec(
          2,
          prec.dynamic(
            1,
            seq(
              $.kMatch,
              field("subject", $._expr),
              $.kOf,
              repeat($.matchCase),
              optional(tr($, "matchCase")),
              optional(
                seq($.kElse, optional(":"), optional(tr($, "_statements"))),
              ),
              $.kEnd,
              ...semicolon,
            ),
          ),
        ),
    ],

    [
      rn("lock"),
      ($) =>
        prec.right(
          1,
          seq(
            choice($.kLock, $.kTrylock),
            field("target", $._expr),
            $.kDo,
            field("body", tr($, "_statement")),
            optional(seq($.kElse, field("elseBody", lastStatement($)))),
          ),
        ),
    ],

    [
      rn("asyncBlock"),
      ($) => prec.right(1, seq($.kAsync, field("body", tr($, "_statement")))),
    ],

    [
      rn("syncBlock"),
      ($) => prec.right(1, seq($.kSync, field("body", tr($, "_statement")))),
    ],

    [
      rn("defer"),
      ($) => prec.right(1, seq($.kDefer, field("body", tr($, "_statement")))),
    ],

    [
      rn("leave"),
      ($) =>
        prec.right(
          1,
          seq($.kLeave, optional(field("value", $._expr)), ...semicolon),
        ),
    ],

    [
      rn("block"),
      ($) =>
        seq($.kBegin, optional(tr($, "_statements")), $.kEnd, ...semicolon),
    ],

    [rn("asm"), ($) => seq($.kAsm, optional($.asmBody), $.kEnd, ...semicolon)],

    [
      rn("with"),
      ($) =>
        seq(
          $.kWith,
          delimited1(field("entity", $._expr)),
          $.kDo,
          field("body", lastStatement($)),
        ),
    ],

    [
      rn("raise"),
      ($) => seq($.kRaise, field("exception", $._expr), ...semicolon),
    ],

    [rn("statement"), ($) => choice(seq($._expr, ...semicolon))],

    [rn("goto"), ($) => seq($.kGoto, $.identifier, ...semicolon)],

    [
      rn("_statement"),
      ($) =>
        choice(
          ...semicolon,
          seq($.assignment, ...semicolon),
          seq($.varDef, ...semicolon),
          alias($[rn("statement")], $.statement),
          alias($[rn("if")], $.if),
          alias($[rn("ifElse")], $.ifElse),
          alias($[rn("while")], $.while),
          alias($[rn("repeat")], $.repeat),
          alias($[rn("for")], $.for),
          alias($[rn("foreach")], $.foreach),
          alias($[rn("try")], $.try),
          alias($[rn("case")], $.case),
          ...enable_if(
            unleashed,
            alias($[rn("match")], $.match),
            alias($[rn("lock")], $.lock),
            alias($[rn("asyncBlock")], $.asyncBlock),
            alias($[rn("syncBlock")], $.syncBlock),
            alias($[rn("defer")], $.defer),
            alias($[rn("leave")], $.leave),
            alias($[rn("staticDef")], $.staticDef),
          ),
          alias($[rn("block")], $.block),
          alias($[rn("with")], $.with),
          alias($[rn("raise")], $.raise),
          alias($[rn("goto")], $.goto),
          alias($[rn("asm")], $.asm),
        ),
    ],
  ]);
}

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check
module.exports = grammar({
  name: "pascal",

  extras: ($) => [$._space, $.comment, $.pp],

  word: ($) => $.identifier,

  conflicts: ($) => [
    // The following conflict rules are only needed because "public" can be
    // a visibility or an attribute. *sigh*
    // TODO: We would probably avoid this by having separate decl* clauses
    // for use inside classes and at unit scope, since the "public"
    // attribute seems to only be valid for standalone routines.
    ...enable_if(
      public_name,
      [$._declProc],
      [$._declOperator],
      [$.declConst],
      [$.declVar],
      [$.declType],
      [$.declProp],
    ),
    // RTTI attributes clash with fpc declaration hints syntax since both
    // are surrounded by brackets.
    ...enable_if(
      rtti,
      [$.declProcFwd],
      [$.declVars],
      [$.declConsts],
      [$.declTypes],
    ),
    // `procedure (` could be a declaration of an anonymous procedure or
    // the call of a function named "procedure" (which doesn't actually
    // make sense, but for Treesitter it does), so we need another conflict
    // here.
    //...enable_if(lambda, [ $.lambda ]),
    // Unleashed dialect: statement forms of if/case/match clash with their
    // expression forms, which can appear as expression statements.
    ...enable_if(
      unleashed,
      [$.statementTr, $.exprCase],
      [$.statementTr, $.exprMatch],
      [$.statement, $.exprCase],
      [$.statement, $.exprMatch],
      // Unleashed statements with single-statement bodies can be ambiguous
      // between their trailing and non-trailing variants; the resulting
      // trees are identical after aliasing.
      [$.lock, $.lockTr],
      [$.asyncBlock, $.asyncBlockTr],
      [$.syncBlock, $.syncBlockTr],
      [$.defer, $.deferTr],
      [$.whileTr],
      [$.forTr],
      [$.foreachTr],
      [$.withTr],
      [$.if, $.ifTr],
      [$.ifTr, $.ifElseTr, $.exprIf],
      [$.if, $.ifTr, $.ifElseTr, $.exprIf],
      [$.if, $.ifElse, $.ifTr, $.ifElseTr, $.exprIf],
      [$._statement, $._statementTr],
      [$.statement, $.statementTr],
      [$.block, $.blockTr],
      [$.asm, $.asmTr],
      [$.raise, $.raiseTr],
      [$.goto, $.gotoTr],
      [$.try, $.tryTr],
      [$.case, $.caseTr],
      [$.match, $.matchTr],
      [$.repeat, $.repeatTr],
      [$.while, $.whileTr],
      [$.for, $.forTr],
      [$.foreach, $.foreachTr],
      [$.with, $.withTr],
      [$.repeatTr, $.exprBinary],
      [$.literalString],
      // Unleashed: tuple types are ambiguous with enums of plain
      // identifiers, e.g. `(a, b)` can be either.
      [$._typeref, $.tupleTypeGroup, $.declEnumValue],
      [$._typeref, $.declEnumValue],
      [$._typeref, $.tupleTypeGroup],
      // Unleashed: record field names vs C-style bitfield bit counts.
      [$.declField, $.declBitfield],
      // Unleashed: `Type(expr)` in type position vs the type-section keyword
      // and tuple/enum member lists.
      [$._ref, $._typeref, $.declEnumValue],
      [$._ref, $._typeref],
      [$._ref, $.declEnumValue],
      // Unleashed: inline static/threadstatic declarations, trailing vs
      // non-trailing variants.
      [$.staticDef, $.staticDefTr],
      // Unleashed: tuple destructuring targets / literals vs parenthesized
      // expressions, e.g. `begin (x, y) := t; end;`
      [$.tupleNames, $._ref],
      // Unleashed: out-variable arguments `f(var x: T := v)` are ambiguous
      // between completing after the type or taking an initializer.
      [$.outVarArg],
    ),
  ],

  rules: {
    root: ($) =>
      optional(
        choice(
          $.program,
          $.library,
          $.unit,
          $._definitions, // For include files
        ),
      ),

    // HIGH LEVEL ----------------------------------------------------------

    program: ($) =>
      seq(
        $.kProgram,
        $.moduleName,
        ";",
        optional($._definitions),
        tr($, "block"),
        $.kEndDot,
      ),

    library: ($) =>
      seq(
        $.kLibrary,
        $.moduleName,
        ";",
        optional($._definitions),
        choice(tr($, "block"), $.kEnd),
        $.kEndDot,
      ),

    unit: ($) =>
      seq(
        $.kUnit,
        $.moduleName,
        ";",
        repeat(
          choice(
            $.interface,
            $.implementation,
            $.initialization,
            $.finalization,
          ),
        ),
        $.kEnd,
        $.kEndDot,
      ),

    interface: ($) => seq($.kInterface, optional($._declarations)),
    implementation: ($) => seq($.kImplementation, optional($._definitions)),
    initialization: ($) =>
      seq($.kInitialization, optional(tr($, "_statements"))),
    finalization: ($) => seq($.kFinalization, optional(tr($, "_statements"))),

    moduleName: ($) => delimited1($.identifier, $.kDot),

    // STATEMENTS ---------------------------------------------------------

    ...statements(false),
    ...statements(true),

    assignment: ($) =>
      op.infix(
        1,
        choice(
          $._expr,
          $.varAssignDef,
          // Unleashed: destructuring assignment, e.g. `(x, y) := (y, x);`
          ...enable_if(unleashed, $.tupleNames),
        ),
        choice(
          $.kAssign,
          ...enable_if(
            fpc,
            $.kAssignAdd,
            $.kAssignSub,
            $.kAssignMul,
            $.kAssignDiv,
          ),
          ...enable_if(
            unleashed,
            $.kAssignDivInt,
            $.kAssignMod,
            $.kAssignShl,
            $.kAssignShr,
          ),
        ),
        $._expr,
      ),
    varAssignDef: ($) =>
      seq(
        $.kVar,
        choice(
          seq($.identifier, optional(seq(":", field("type", $.typeref)))),
          // Unleashed: inline var tuple destructuring, `var (x, y) := t;`
          ...enable_if(unleashed, $.tupleNames),
        ),
      ),
    // Unleashed: tuple destructure target, `(x, y)`. Requires at least two
    // names so that `(x)` stays a parenthesized expression.
    tupleNames: ($) =>
      seq("(", $.identifier, ",", delimited1($.identifier), ")"),
    varDef: ($) => seq($.kVar, $.identifier, ":", field("type", $.typeref)),
    label: ($) => seq($.identifier, ":"),
    caseLabel: ($) => seq(delimited1(choice($._expr, $.range)), ":"),

    _statements: ($) => repeat1(choice($.varDef, $._statement, $.label)),
    _statementsTr: ($) =>
      seq(
        repeat(choice($._statement, $.label)),
        choice(tr($, "_statement"), $._statement),
      ),

    statements: ($) => $._statements,
    statementsTr: ($) => $._statementsTr,

    asmBody: ($) =>
      repeat1(
        choice(
          ///([a-zA-Z0-9_]+([eE][nN][dD])|[eE][nN][dD][a-zA-Z0-9_]+|([^eE]|[eE][^nN]|[eE][nN][^dD]))+/,
          $.identifier, // Identifiers
          /[0-9a-fA-F]/, // Numbers
          /[.,:;+\\\-*\x5B\]<>&%$]/, // Punctuation ('\x5B' = '[': required escape in Rust regex)
          /\([^*]|\)/, // Parentheses that are not comments
        ),
      ),

    // EXPRESSIONS ---------------------------------------------------------

    _expr: ($) => choice($._ref, $.exprBinary, $.exprUnary),

    _ref: ($) =>
      choice(
        ...enable_if(
          templates && fpc,
          // TODO: Ideally, the kSpecialize should be part of exprTpl,
          // but for some reason this leads to a rule conflict, so for
          // now we just put it here.
          //
          // Also, we have to write the rule in this weird weird way,
          // because if we just do
          //
          //   seq(optional($.kSpecialize), $.identifier)
          //
          // then we can't have a standalone identifier named
          // "specialize". (Bug in tree-sitter?)
          prec.left(
            choice(
              seq($.kSpecialize, $.identifier),
              seq(alias($.kSpecialize, $.identifier)),
            ),
          ),
        ),
        $.identifier,
        $._literal,
        $.inherited,
        $.exprDot,
        $.exprBrackets,
        $.exprParens,
        $.exprSubscript,
        $.exprCall,
        alias($.exprDeref, $.exprUnary),
        alias($.exprAs, $.exprBinary),
        ...enable_if(templates, $.exprTpl),
        ...enable_if(lambda, $.lambda),
        ...enable_if(
          unleashed,
          $.exprIf,
          $.exprCase,
          $.exprMatch,
          $.tupleLiteral,
        ),
      ),

    lambda: ($) =>
      seq(
        choice($.kProcedure, $.kFunction),
        field("args", optional($.declArgs)),
        optional(seq(":", field("type", $.typeref))),
        field("local", optional($._definitions)),
        field("body", choice(tr($, "block"), tr($, "asm"))),
      ),

    inherited: ($) => prec.right(seq($.kInherited, optional($.identifier))),

    exprDot: ($) => op.infix(5, $._ref, $.kDot, $._ref),
    exprDeref: ($) => op.postfix(4, $._expr, $.kHat),

    exprAs: ($) => op.infix(3, $._expr, $.kAs, $._expr),

    // Unfortunately, we can't use $.exprArgs for $.exprTpl because the
    // parser cannot handle it.
    //
    // There are two conflicting rules:
    //
    //   0. Binary comparison: a < b
    //   1. Template use:      a < b >
    //                         ^^^^^
    //                         prefix
    //
    // In order for this to work, the prefix must produce the same nodes in
    // both cases. This is not the case when we introduce a wrapper node.
    //
    // Example:
    //
    //   exprBinary
    //     identifier
    //     <
    //     identifier
    //
    //   vs.
    //
    //   exprTpl
    //     exprArgs <-- extra node
    //       identifier
    //       <
    //       identifier
    //       >
    //
    // Basically the way this works is that there is a tentative node like
    // "exprTplOrBinary", which looks like this:
    //
    //   exprTplOrBinary
    //     identifier
    //     <
    //     identifier
    //
    // At this point we don't yet know what we are dealing with.  The next
    // token will determine whether we are dealing with a comparison or a
    // template. Then the existing node is simply "renamed". Because of
    // this, we can't have an extra node in only one of the branches.
    //
    exprTpl: ($) =>
      op.args(5, $._ref, $.kLt, delimited1($._expr, ",", 5), $.kGt),
    exprSubscript: ($) => op.args(5, $._ref, "[", $.exprArgs, "]"),
    exprCall: ($) => op.args(5, $._ref, "(", optional($.exprArgs), ")"),

    // Pascal legacy string formatting for WriteLn(foo:4:3) etc.
    legacyFormat: ($) => repeat1(seq(":", $._expr)),

    exprArgs: ($) =>
      delimited1(
        seq(
          choice(
            $._expr,
            // Unleashed: inline out-variable `f(var x)` and discard `f(_)`
            ...enable_if(unleashed, $.outVarArg, $.discardArg),
          ),
          optional($.legacyFormat),
        ),
      ),

    // Unleashed: `f(var x)` declares an out-variable at the call site; the
    // type annotation and seed initializer are optional.
    outVarArg: ($) =>
      seq(
        $.kVar,
        field("name", $.identifier),
        optional(seq(":", field("type", $.typeref))),
        optional(seq($.kAssign, field("value", $._expr))),
      ),

    // Unleashed: `f(_)` discards an out value.
    discardArg: ($) => $.kWildcard,

    exprBinary: ($) =>
      choice(
        op.infix(1, $._expr, $.kLt, $._expr),
        op.infix(1, $._ref, $.kLt, $._expr),
        op.infix(1, $._expr, $.kEq, $._expr),
        op.infix(1, $._expr, $.kNeq, $._expr),
        op.infix(1, $._expr, $.kGt, $._expr),
        op.infix(1, $._expr, $.kLte, $._expr),
        op.infix(1, $._expr, $.kGte, $._expr),
        op.infix(1, $._expr, $.kIn, $._expr),
        op.infix(1, $._expr, $.kIs, $._expr),

        op.infix(2, $._expr, $.kAdd, $._expr),
        op.infix(2, $._expr, $.kSub, $._expr),
        op.infix(2, $._expr, $.kOr, $._expr),
        op.infix(2, $._expr, $.kXor, $._expr),

        op.infix(3, $._expr, $.kMul, $._expr),
        op.infix(3, $._expr, $.kFdiv, $._expr),
        op.infix(3, $._expr, $.kDiv, $._expr),
        op.infix(3, $._expr, $.kMod, $._expr),
        op.infix(3, $._expr, $.kAnd, $._expr),
        op.infix(3, $._expr, $.kShl, $._expr),
        op.infix(3, $._expr, $.kShr, $._expr),
      ),

    exprUnary: ($) =>
      choice(
        op.prefix(4, $.kNot, $._expr),
        op.prefix(4, $.kAdd, $._expr),
        op.prefix(4, $.kSub, $._expr),
        op.prefix(4, $.kAt, $._expr),
        ...enable_if(unleashed, op.prefix(4, $.kAwait, $._expr)),
      ),

    // Unleashed dialect: expression forms of if/case/match, which yield a
    // value, e.g. `x := if c then 1 else 2;`
    // The negative precedence makes the statement forms win the conflicts
    // against these when both parses are possible.
    exprIf: ($) =>
      prec.right(
        -1,
        seq(
          $.kIf,
          field("condition", $._expr),
          $.kThen,
          field("then", $._expr),
          $.kElse,
          field("else", $._expr),
        ),
      ),

    exprCase: ($) =>
      prec(
        -1,
        seq(
          $.kCase,
          field("subject", $._expr),
          $.kOf,
          repeat1(seq($.caseLabel, field("value", $._expr), optional(";"))),
          optional(
            seq($.kElse, optional(":"), field("else", $._expr), optional(";")),
          ),
          $.kEnd,
        ),
      ),

    exprMatch: ($) =>
      prec(
        -1,
        seq(
          $.kMatch,
          field("subject", $._expr),
          $.kOf,
          repeat1(
            seq(
              field("pattern", $.matchPattern),
              ":",
              field("value", $._expr),
              optional(";"),
            ),
          ),
          optional(
            seq($.kElse, optional(":"), field("else", $._expr), optional(";")),
          ),
          $.kEnd,
        ),
      ),

    matchPattern: ($) =>
      choice($.kWildcard, $.kOtherwise, delimited1(choice($._expr, $.range))),

    exprParens: ($) => prec.left(5, seq("(", $._expr, ")")),

    // Unleashed: tuple literals, `(1, 2)` positional and `(a: 1, b: 2)`
    // named. The low precedence keeps single-element parens in exprParens
    // and parenthesized initializers in their own rules.
    tupleLiteral: ($) =>
      prec(-1, seq("(", delimited1($.tupleLiteralField, ","), ")")),

    tupleLiteralField: ($) =>
      choice($._expr, seq(field("name", $.identifier), ":", $._expr)),

    // Set or array literal
    exprBrackets: ($) => seq("[", delimited(choice($._expr, $.range)), "]"),

    // TYPES ---------------------------------------------------------------

    type: ($) =>
      pp(
        $,
        choice(
          $.typeref,
          $.declMetaClass,
          // Dynamic precedence: `(a, b)` in type position is ambiguous
          // between an enum of plain identifiers and an unleashed tuple
          // type; the enum wins for backward compatibility. Tuple types
          // with named groups (`(x, y: integer)`) are unambiguous.
          prec.dynamic(1, $.declEnum),
          $.declSet,
          $.declArray,
          $.declFile,
          $.declString,
          $.declProcRef,
          // Unleashed: anonymous tuple types, `(integer, string)` /
          // `(x, y: integer)`
          ...enable_if(unleashed, $.declTuple),
        ),
      ),

    typeref: ($) =>
      seq(
        ...enable_if(fpc, field("_dummy", optional($.kSpecialize))),
        $._typeref,
        ...enable_if(delphi, optional(seq($.kDeprecated, $._expr))),
      ),

    _typeref: ($) =>
      choice(
        $.identifier,
        $.typerefDot,
        ...enable_if(templates, $.typerefTpl),
        $.typerefPtr,
        // Unleashed: `Type(expr)` yields the static type of an expression
        ...enable_if(unleashed, $.typerefTypeOf),
      ),

    typerefDot: ($) => op.infix(1, $._typeref, $.kDot, $._typeref),
    typerefTpl: ($) => op.args(1, $._typeref, $.kLt, $.typerefArgs, $.kGt),
    typerefPtr: ($) => op.prefix(1, $.kHat, $._typeref),
    typerefArgs: ($) => delimited1($._typeref),

    // Unleashed: `Type(expr)` intrinsic as a type, e.g. `y: Type(x);`
    typerefTypeOf: ($) => seq($.kType, "(", $._expr, ")"),

    // Unleashed: anonymous tuple types. Groups are separated by `,` or `;`;
    // a group is either a bare type (positional) or `name[, name...]: type`.
    declTuple: ($) =>
      seq("(", delimited1($.tupleTypeGroup, choice(",", ";")), ")"),

    tupleTypeGroup: ($) =>
      choice(
        field("type", $.typeref),
        seq(
          field("name", delimited1($.identifier)),
          ":",
          field("type", $.typeref),
        ),
      ),

    // GENERIC TYPE DECLARATION --------------------------------------------
    //
    // E.g. Foo<A: B, C: D<E>>.XYZ<T>
    //           ^     ^
    //     Note the optional constraints, which makes this different from a
    //     specialization
    //
    // We treat regular names as a special case of generic names. I.e. if
    // you see $._genericName somewhere, it doesn't mean that the name HAS
    // to be generic, it could just be a regular name like "TFoobar" or
    // "MyUnit.Foo".

    genericDot: ($) => op.infix(1, $._genericName, $.kDot, $._genericName),
    genericTpl: ($) => op.args(2, $._genericName, $.kLt, $.genericArgs, $.kGt),

    _genericName: ($) =>
      choice($.identifier, $.genericDot, ...enable_if(templates, $.genericTpl)),
    genericArgs: ($) => delimited1($.genericArg, ";"),
    genericArg: ($) =>
      seq(
        field("name", delimited1($.identifier)),
        field("type", optional(seq(":", $.typeref))),
        field("defaultValue", optional($.defaultValue)),
      ),

    // LITERALS -----------------------------------------------------------

    _literal: ($) =>
      choice($.literalString, $.literalNumber, $.kNil, $.kTrue, $.kFalse),
    literalString: ($) => repeat1($._literalString),
    _literalString: ($) =>
      choice(
        /'[^']*'/,
        $.literalChar,
        ...enable_if(
          unleashed,
          /`[^`]*`/,
          /'''[\s\S]*?'''/,
          /"""[\s\S]*?"""/,
          $.literalInterpolatedString,
        ),
      ),
    literalInterpolatedString: ($) =>
      seq(
        "$'",
        repeat(
          choice(
            /[^'{]+/,
            // The braces need a higher lexical precedence than the `comment`
            // extra, which would otherwise swallow `{expr}` as a comment.
            seq(
              token(prec(1, "{")),
              $._expr,
              optional(seq(":", $._expr)),
              token(prec(1, "}")),
            ),
          ),
        ),
        "'",
      ),
    literalChar: ($) => seq("#", $._literalInt),
    literalNumber: ($) => choice($._literalInt, $._literalFloat),
    _literalInt: () =>
      choice(
        token.immediate(/[-+]?[0-9][0-9_]*/),
        token.immediate(/\$[a-fA-F0-9][a-fA-F0-9_]*/),
      ),
    _literalFloat: () =>
      prec(10, /[-+]?([0-9][0-9_]*)?\.?[0-9][0-9_]*(e[+-]?[0-9]+)?/),

    range: ($) => seq($._expr, "..", $._expr),

    // DEFINITIONS --------------------------------------------------------

    _definitions: ($) => repeat1($._definition),
    _definition: ($) =>
      choice(
        $.declTypes,
        $.declVars,
        $.declConsts,
        $.defProc,
        alias($.declProcFwd, $.declProc),
        $.declLabels,
        $.declUses,
        $.declExports,
        // Unleashed: `static` / `threadstatic` / `tstatic` declaration
        // section before a routine body
        ...enable_if(unleashed, $.declStatics),

        // Not actually valid syntax, but helps the parser recover:
        prec(-1, $.blockTr),
      ),

    defProc: ($) =>
      seq(
        /*pp($,*/ field("header", $.declProc) /*)*/,
        pp(
          $,
          field("local", optional($._definitions)),
          field("body", choice(tr($, "block"), tr($, "asm"))),
          ";",
        ),
      ),

    declProcFwd: ($) =>
      seq(
        $._declProc,
        choice(seq($.kForward, ";"), $.procExternal),
        repeat($._procAttribute),
      ),

    // DECLARATIONS -------------------------------------------------------

    _visibility: ($) =>
      choice($.kPublished, $.kPublic, $.kProtected, $.kPrivate),

    _declarations: ($) =>
      repeat1(
        choice(
          $.declTypes,
          $.declVars,
          $.declConsts,
          $.declProc,
          $.declProp,
          alias($.declProcFwd, $.declProc),
          $.declUses,
          $.declLabels,
          $.declExports,
        ),
      ),
    _classDeclarations: ($) =>
      repeat1(
        choice($.declTypes, $.declVars, $.declConsts, $.declProc, $.declProp),
      ),

    defaultValue: ($) => seq($.kEq, $._initializer),

    // Declaration sections

    declUses: ($) => seq($.kUses, delimited($.moduleName), ";"),
    declExports: ($) => seq($.kExports, delimited($.declExport), ";"),

    declTypes: ($) => seq($.kType, repeat($.declType)),

    declVars: ($) =>
      seq(optional($.kClass), choice($.kVar, $.kThreadvar), repeat($.declVar)),

    // Unleashed: `static` / `threadstatic` / `tstatic` declaration section,
    // parallel to `var`, with optional `=` (compile-time) or `:=`
    // (inferred) initializers.
    declStatics: ($) =>
      seq(
        choice($.kStatic, $.kThreadstatic, $.kTstatic),
        repeat1($.declStaticVar),
      ),

    declStaticVar: ($) =>
      seq(
        field("name", delimited1($.identifier)),
        optional(seq(":", field("type", $.type))),
        optional(seq(choice($.kEq, $.kAssign), field("value", $._initializer))),
        ";",
      ),

    declConsts: ($) =>
      seq(
        optional($.kClass),
        choice($.kConst, $.kResourcestring),
        repeat($.declConst),
      ),

    // Declarations

    declType: ($) =>
      seq(
        ...enable_if(rtti, optional($.rttiAttributes)),
        ...enable_if(fpc, optional($.kGeneric)),
        field("name", $._genericName),
        $.kEq,
        field(
          "type",
          choice(
            seq(optional($.kType), $.type),
            choice($.type),
            $.declClass,
            $.declIntf,
            $.declHelper,
          ),
        ),
        ";",
        repeat($._procAttribute),
      ),

    declProc: ($) =>
      seq(
        ...enable_if(rtti, optional($.rttiAttributes)),
        choice($._declProc, $._declOperator),
      ),

    declVar: ($) =>
      seq(
        ...enable_if(rtti, optional($.rttiAttributes)),
        field("name", delimited1($.identifier)),
        ":",
        field("type", $.type),
        optional(
          choice(
            seq($.kAbsolute, $._ref),
            field("defaultValue", $.defaultValue),
          ),
        ),
        ";",
        repeat(choice($._procAttribute, $.procExternal)),
      ),

    declConst: ($) =>
      seq(
        ...enable_if(rtti, optional($.rttiAttributes)),
        field("name", $.identifier),
        optional(seq(":", field("type", $.type))),
        field("defaultValue", $.defaultValue),
        ";",
        repeat($._procAttribute),
      ),

    declLabels: ($) => seq($.kLabel, delimited1($.declLabel), ";"),
    declLabel: ($) => field("name", $.identifier),

    declExport: ($) =>
      seq($._genericName, repeat(seq(choice($.kName, $.kIndex), $._expr))),

    // Type declarations

    declEnum: ($) => seq("(", delimited1($.declEnumValue), ")"),
    declEnumValue: ($) =>
      seq(
        field("name", $.identifier),
        field("value", optional($.defaultValue)),
      ),
    declSet: ($) => seq($.kSet, $.kOf, $.type),
    declArray: ($) =>
      seq(
        optional($.kPacked),
        $.kArray,
        optional(seq("[", delimited(choice($.range, $._expr)), "]")),
        $.kOf,
        $.type,
      ),
    declFile: ($) => seq($.kFile, optional(seq($.kOf, $.type))),
    declString: ($) =>
      prec.left(seq($.kString, optional(seq("[", choice($._expr), "]")))),

    declProcRef: ($) =>
      prec.right(
        1,
        seq(
          optional(seq($.kReference, $.kTo)),
          choice($.kProcedure, $.kFunction),
          field("args", optional($.declArgs)),
          optional(seq(":", field("type", $.typeref))),
          optional(seq($.kOf, $.kObject)),
        ),
      ),

    declMetaClass: ($) => seq($.kClass, $.kOf, $.typeref),

    declClass: ($) =>
      seq(
        optional(choice($.kPacked, ...enable_if(unleashed, $.kBitpacked))),
        optional(choice($.kAbstract, $.kSealed)),
        choice(
          $.kClass,
          // Unleashed: `bitpacked record of T` establishes a default field
          // type for C-style bitfields inside.
          ...enable_if(
            unleashed,
            seq($.kRecord, optional(seq($.kOf, $.typeref))),
          ),
          $.kRecord,
          $.kObject,
          ...enable_if(objc, $.kObjcclass, $.kObjccategory, $.kObjcprotocol),
        ),
        ...enable_if(
          objc,
          optional(seq($.kExternal, optional(seq($.kName, $._expr)))),
        ),
        optional(
          choice(
            $.kAbstract,
            $.kSealed,
            ...enable_if(
              objc,
              seq($.kExternal, optional(seq($.kName, $._expr))),
            ),
          ),
        ),
        // Unleashed: `bitpacked record of T` establishes a default field
        // type for C-style bitfields inside.
        field("parent", optional(seq("(", delimited($.typeref), ")"))),
        optional($._declClass),
      ),

    declIntf: ($) =>
      seq(
        optional($.kPacked),
        choice($.kInterface, ...enable_if(delphi, $.kDispInterface)),
        field("parent", optional(seq("(", delimited($.typeref), ")"))),
        field("guid", optional($.guid)),
        optional($._declClass),
      ),

    declHelper: ($) =>
      seq(
        choice($.kClass, $.kRecord, $.kType),
        $.kHelper,
        field("parent", optional(seq("(", delimited($.typeref), ")"))),
        $.kFor,
        $.typeref,
        $._declClass,
      ),

    // Stuff for class/record/interface declarations

    guid: ($) => prec(1, seq("[", $._ref, "]")),

    _declClass: ($) =>
      seq(
        optional($._declFields),
        optional($._classDeclarations),
        repeat($.declSection),
        optional($.declVariant),
        $.kEnd,
      ),

    declSection: ($) =>
      seq(
        optional($.kStrict),
        choice($._visibility, ...enable_if(objc, $.kRequired, $.kOptional)),
        optional($._declFields),
        optional($._classDeclarations),
      ),

    _declFields: ($) =>
      repeat1(
        choice(
          $.declField,
          // Unleashed composable records
          ...enable_if(
            unleashed,
            $.declEmbed,
            $.declUnion,
            $.declAnonRecord,
            $.declBitfield,
            $.declPad,
          ),
        ),
      ),

    declField: ($) =>
      seq(
        ...enable_if(rtti, optional($.rttiAttributes)),
        field(
          "name",
          delimited1(
            choice(
              $.identifier,
              // Unleashed: `embed` / `union` / `pad` are contextual
              // keywords; keep them usable as field names.
              ...enable_if(
                unleashed,
                alias($.kEmbed, $.identifier),
                alias($.kUnion, $.identifier),
                alias($.kPad, $.identifier),
              ),
            ),
          ),
        ),
        ":",
        field("type", $.type),
        field("defaultValue", optional($.defaultValue)),
        ";",
      ),

    // Unleashed: anonymous embed, `embed TPoint;` — flattens the embedded
    // record's fields into the enclosing record scope.
    declEmbed: ($) => seq($.kEmbed, field("type", $.typeref), ";"),

    // Unleashed: C-style untagged memory overlap. Each element between
    // `union` and `end;` is one overlapping variant; optional modifiers
    // `of T`, `size N`, `bitsize N`, `align N`, `bitalign N` follow the
    // `union` keyword.
    declUnion: ($) =>
      seq(
        $.kUnion,
        repeat($.unionModifier),
        repeat1($._recordElement),
        $.kEnd,
        ";",
      ),

    unionModifier: ($) =>
      choice(
        seq($.kOf, $.typeref),
        seq($.kSize, $._expr),
        seq($.kBitsize, $._expr),
        seq($.kAlign, $._expr),
        seq($.kBitalign, $._expr),
      ),

    // Unleashed: inline anonymous record body, `record ... end;`, also with
    // `packed` / `bitpacked` prefixes; `bitpacked record of T` enables the
    // C-style bitfield shorthand inside.
    declAnonRecord: ($) =>
      seq(
        optional(choice($.kPacked, $.kBitpacked)),
        $.kRecord,
        optional(seq($.kOf, $.typeref)),
        repeat($._recordElement),
        $.kEnd,
        ";",
      ),

    // Unleashed: C-style bitfield, `flags: 4;` — a bit count instead of a
    // type. Restricted to literal bit counts so that it cannot be confused
    // with a regular field declaration.
    declBitfield: ($) =>
      seq(
        field("name", delimited1($.identifier)),
        ":",
        field("bits", $.literalNumber),
        ";",
      ),

    // Unleashed: anonymous padding / alignment marker in bitfield records.
    declPad: ($) => seq($.kPad, field("count", $.literalNumber), ";"),

    _recordElement: ($) =>
      choice(
        $.declField,
        $.declEmbed,
        $.declAnonRecord,
        $.declBitfield,
        $.declPad,
        $.declUnion,
      ),

    declProp: ($) =>
      seq(
        ...enable_if(rtti, optional($.rttiAttributes)),
        optional($.kClass),
        $.kProperty,
        field("name", $.identifier),
        field("args", optional($.declPropArgs)),
        ":",
        field("type", $.type),
        repeat(
          choice(
            seq($.kIndex, field("index", $._expr)),
            ...enable_if(delphi, seq($.kDispId, field("dispid", $._expr))),
            seq($.kRead, field("getter", $.identifier)),
            seq($.kWrite, field("setter", $.identifier)),
            seq($.kImplements, field("implements", delimited($._expr))),
            seq($.kDefault, field("defaultValue", $._expr)),
            seq($.kStored, field("stored", $._expr)),
            $.kNodefault,
          ),
        ),
        ";",
        repeat($._procAttribute),
      ),

    declPropArgs: ($) => seq("[", delimited($.declArg, ";"), "]"),

    // Variant records

    declVariant: ($) =>
      prec.right(
        seq(
          $.kCase,
          field("name", optional(seq($.identifier, ":"))),
          field("type", $.typeref),
          $.kOf,
          delimited1($.declVariantClause, ";"),
          optional(";"),
        ),
      ),

    declVariantClause: ($) =>
      seq(
        $.caseLabel,
        "(",
        choice(
          seq(
            delimited(alias($.declVariantField, $.declField), ";"),
            optional(seq(";", $.declVariant)),
          ),
          seq($.declVariant),
        ),
        optional(";"),
        ")",
      ),

    declVariantField: ($) =>
      seq(
        field("name", delimited1($.identifier)),
        ":",
        field("type", $.type),
        field("defaultValue", optional($.defaultValue)),
      ),

    // Stuff for procedure / function / operator declarations

    _declProc: ($) =>
      seq(
        ...enable_if(fpc, optional($.kGeneric)),
        optional($.kClass),
        choice($.kProcedure, $.kFunction, $.kConstructor, $.kDestructor),
        field("name", $._genericName),
        field("args", optional($.declArgs)),
        optional(seq(":", field("type", $.typeref))),
        field("assign", optional($.defaultValue)),
        ";",
        repeat($._procAttributeNoExt),
      ),

    _declOperator: ($) =>
      seq(
        optional($.kClass),
        $.kOperator,
        field("name", $._operatorName),
        field("args", optional($.declArgs)),
        ...enable_if(fpc, field("resultName", optional($.identifier))),
        ":",
        field("type", $.type),
        field("assign", optional($.defaultValue)),
        ";",
        repeat($._procAttributeNoExt),
      ),

    operatorDot: ($) => op.infix(0, $._genericName, $.kDot, $.operatorName),
    _operatorName: ($) =>
      seq(
        choice(
          $._genericName,
          ...enable_if(fpc, $.operatorName, alias($.operatorDot, $.genericDot)),
        ),
      ),
    operatorName: ($) =>
      choice(
        $.kDot,
        $.kLt,
        $.kEq,
        $.kNeq,
        $.kGt,
        $.kLte,
        $.kGte,
        $.kAdd,
        $.kSub,
        $.kMul,
        $.kFdiv,
        $.kDiv,
        $.kMod,
        $.kAssign,
        $.kOr,
        $.kXor,
        $.kAnd,
        $.kShl,
        $.kShr,
        $.kNot,
        $.kIn,
      ),

    declArgs: ($) => seq("(", delimited($.declArg, ";"), ")"),

    declArg: ($) =>
      choice(
        seq(
          choice($.kVar, $.kConst, $.kOut, $.kConstref),
          field("name", delimited1($.identifier)),
          optional(
            seq(
              ":",
              field("type", $.type),
              field("defaultValue", optional($.defaultValue)),
            ),
          ),
        ),
        seq(
          field("name", delimited1($.identifier)),
          ":",
          field("type", $.type),
          field("defaultValue", optional($.defaultValue)),
        ),
      ),

    // Attributes & declaration hints

    _procAttribute: ($) =>
      /*pp($,*/ choice(
        seq(field("attribute", $.procAttribute), ";"),
        // FPC-specific syntax, e.g. procedure myproc; [public; alias:'bla'; cdecl];
        ...enable_if(
          fpc,
          seq(
            "[",
            delimited(
              field("attribute", choice($.procAttribute, $.procExternal)),
            ),
            "]",
            ";",
          ),
        ),
      ) /*)*/,
    _procAttributeNoExt: ($) =>
      /*pp($,*/ choice(
        seq(field("attribute", $.procAttribute), ";"),
        // FPC-specific syntax, e.g. procedure myproc; [public; alias:'bla'; cdecl];
        ...enable_if(
          fpc,
          seq(
            "[",
            delimited(field("attribute", choice($.procAttribute)), ";"),
            "]",
            ";",
          ),
        ),
      ) /*)*/,

    procAttribute: ($) =>
      choice(
        $.kStatic,
        $.kVirtual,
        $.kDynamic,
        $.kAbstract,
        $.kOverride,
        $.kOverload,
        $.kReintroduce,
        $.kInline,
        $.kStdcall,
        $.kCdecl,
        $.kPascal,
        $.kRegister,
        $.kSafecall,
        $.kAssembler,
        $.kNoreturn,
        $.kLocal,
        $.kFar,
        $.kNear,
        $.kDefault,
        $.kNodefault,
        $.kDeprecated,
        $.kExperimental,

        seq(choice(seq($.kMessage, optional($.kName)), $.kDeprecated), $._expr),

        ...enable_if(
          fpc,
          $.kPlatform,
          $.kUnimplemented,
          $.kCppdecl,
          $.kCvar,
          $.kMwpascal,
          $.kNostackframe,
          $.kInterrupt,
          $.kIocheck,
          $.kHardfloat,
          $.kSoftfloat,
          $.kMs_abi_default,
          $.kMs_abi_cdecl,
          $.kSaveregisters,
          $.kSysv_abi_default,
          $.kSysv_abi_cdecl,
          $.kVectorcall,
          $.kVarargs,
          $.kWinapi,
          ...enable_if(public_name, $.kPublic),
          seq(
            choice(
              $.kExport,
              seq($.kAlias, ":"),
              ...enable_if(public_name, seq($.kPublic, $.kName)),
            ),
            $._expr,
          ),
        ),

        ...enable_if(delphi, field("dispid", seq($.kDispId, $._expr))),

        // Unleashed: zero-initialize every local at routine entry
        ...enable_if(unleashed, $.kZeroinit),
      ),

    rttiAttributes: ($) =>
      repeat1(
        seq(
          // Note: "Identifier:" is for tagging parameters of procedures (Delphi)
          "[",
          optional(seq($.identifier, ":")),
          delimited($._ref),
          "]",
        ),
      ),

    procExternal: ($) =>
      seq(
        $.kExternal,
        optional($._expr),
        optional(seq(choice($.kName, $.kIndex), $._expr)),
        ...enable_if(delphi, optional($.kDelayed)),
        ";",
      ),

    // INITIALIZERS --------------------------------------------------------

    _initializer: ($) =>
      prec(2, seq(choice($._expr, $.recInitializer, $.arrInitializer))),

    // record initializer
    recInitializer: ($) =>
      seq("(", delimited1($.recInitializerField, ";"), ")"),

    recInitializerField: ($) =>
      choice(
        seq(field("name", $.identifier), ":", field("value", $._initializer)),
        field("value", $._initializer),
      ),

    // array initializer
    arrInitializer: ($) => prec(1, seq("(", delimited1($._initializer), ")")),

    // TERMINAL SYMBOLS ----------------------------------------------------

    kProgram: () => /program/i,
    kLibrary: () => /library/i,
    kUnit: () => /unit/i,
    kUses: () => /uses/i,
    kDispInterface: () => /dispinterface/i,
    kImplementation: () => /implementation/i,
    kInitialization: () => /initialization/i,
    kFinalization: () => /finalization/i,
    kEndDot: () => ".",

    kBegin: () => /begin/i,
    kEnd: () => /end/i,
    kAsm: () => /asm/i,

    kVar: () => /var/i,
    kThreadvar: () => /threadvar/i,
    kConst: () => /const/i,
    kConstref: () => /constref/i,
    kResourcestring: () => /resourcestring/i,
    kOut: () => /out/i,
    kType: () => /type/i,
    kLabel: () => /label/i,
    kExports: () => /exports/i,

    kAbsolute: () => /absolute/i,

    kProperty: () => /property/i,
    kRead: () => /read/i,
    kWrite: () => /write/i,
    kImplements: () => /implements/i,
    kDefault: () => /default/i,
    kNodefault: () => /nodefault/i,
    kStored: () => /stored/i,
    kIndex: () => /index/i,
    kDispId: () => /dispid/i,

    kClass: () => /class/i,
    kInterface: () => /interface/i,
    kObject: () => /object/i,
    kRecord: () => /record/i,
    kObjcclass: () => /objcclass/i,
    kObjccategory: () => /objccategory/i,
    kObjcprotocol: () => /objcprotocol/i,
    kArray: () => /array/i,
    kFile: () => /file/i,
    kString: () => /string/i,
    kSet: () => /set/i,
    kOf: () => /of/i,
    kHelper: () => /helper/i,
    kPacked: () => /packed/i,

    kGeneric: () => /generic/i,
    kSpecialize: () => /specialize/i,

    kDot: () => ".",
    kLt: () => "<",
    kEq: () => "=",
    kNeq: () => "<>",
    kGt: () => ">",
    kLte: () => "<=",
    kGte: () => ">=",
    kAdd: () => "+",
    kSub: () => "-",
    kMul: () => "*",
    kFdiv: () => "/",
    kAt: () => "@",
    kHat: () => "^",
    kAssign: () => ":=",
    kAssignAdd: () => "+=", // Freepascal
    kAssignSub: () => "-=", // Freepascal
    kAssignMul: () => "*=", // Freepascal
    kAssignDiv: () => "/=", // Freepascal
    kOr: () => /or/i,
    kXor: () => /xor/i,
    kDiv: () => /div/i,
    kMod: () => /mod/i,
    kAnd: () => /and/i,
    kShl: () => /shl/i,
    kShr: () => /shr/i,
    kNot: () => /not/i,
    kIs: () => /is/i,
    kAs: () => /as/i,
    kIn: () => /in/i,

    kFor: () => /for/i,
    kTo: () => /to/i,
    kDownto: () => /downto/i,
    kIf: () => /if/i,
    kThen: () => /then/i,
    kElse: () => /else/i,
    kDo: () => /do/i,
    kWhile: () => /while/i,
    kRepeat: () => /repeat/i,
    kUntil: () => /until/i,
    kTry: () => /try/i,
    kExcept: () => /except/i,
    kFinally: () => /finally/i,
    kRaise: () => /raise/i,
    kOn: () => /on/i,
    kCase: () => /case/i,
    kWith: () => /with/i,
    kGoto: () => /goto/i,

    kFunction: () => /function/i,
    kProcedure: () => /procedure/i,
    kConstructor: () => /constructor/i,
    kDestructor: () => /destructor/i,
    kOperator: () => /operator/i,
    kReference: () => /reference/i,

    kPublished: () => /published/i,
    kPublic: () => /public/i,
    kProtected: () => /protected/i,
    kPrivate: () => /private/i,
    kStrict: () => /strict/i,
    kRequired: () => /required/i,
    kOptional: () => /optional/i,

    kForward: () => /forward/i,

    kStatic: () => /static/i,
    kVirtual: () => /virtual/i,
    kAbstract: () => /abstract/i,
    kSealed: () => /sealed/i,
    kDynamic: () => /dynamic/i,
    kOverride: () => /override/i,
    kOverload: () => /overload/i,
    kReintroduce: () => /reintroduce/i,
    kInherited: () => /inherited/i,
    kInline: () => /inline/i,

    kStdcall: () => /stdcall/i,
    kCdecl: () => /cdecl/i,
    kCppdecl: () => /cppdecl/i,
    kPascal: () => /pascal/i,
    kRegister: () => /register/i,
    kMwpascal: () => /mwpascal/i,
    kExternal: () => /external/i,
    kName: () => /name/i,
    kMessage: () => /message/i,
    kDeprecated: () => /deprecated/i,
    kExperimental: () => /experimental/i,
    kPlatform: () => /platform/i,
    kUnimplemented: () => /unimplemented/i,
    kCvar: () => /cvar/i,
    kExport: () => /export/i,
    kFar: () => /far/i,
    kNear: () => /near/i,
    kSafecall: () => /safecall/i,
    kAssembler: () => /assembler/i,
    kNostackframe: () => /nostackframe/i,
    kInterrupt: () => /interrupt/i,
    kNoreturn: () => /noreturn/i,
    kIocheck: () => /iocheck/i,
    kLocal: () => /local/i,
    kHardfloat: () => /hardfloat/i,
    kSoftfloat: () => /softfloat/i,
    kMs_abi_default: () => /ms_abi_default/i,
    kMs_abi_cdecl: () => /ms_abi_cdecl/i,
    kSaveregisters: () => /saveregisters/i,
    kSysv_abi_default: () => /sysv_abi_default/i,
    kSysv_abi_cdecl: () => /sysv_abi_cdecl/i,
    kVectorcall: () => /vectorcall/i,
    kVarargs: () => /varargs/i,
    kWinapi: () => /winapi/i,
    kAlias: () => /alias/i,
    // Delphi
    kDelayed: () => /delayed/i,

    kNil: () => /nil/i,
    kTrue: () => /true/i,
    kFalse: () => /false/i,

    kIfdef: () => /ifdef/i,
    kIfndef: () => /ifndef/i,
    kEndif: () => /endif/i,

    // Unleashed dialect
    kAsync: () => /async/i,
    kAwait: () => /await/i,
    kMatch: () => /match/i,
    kOtherwise: () => /otherwise/i,
    kLock: () => /lock/i,
    kTrylock: () => /trylock/i,
    kDefer: () => /defer/i,
    kAutofree: () => /autofree/i,
    kThreadstatic: () => /threadstatic/i,
    kTstatic: () => /tstatic/i,
    kStep: () => /step/i,
    kLeave: () => /leave/i,
    kEmbed: () => /embed/i,
    kUnion: () => /union/i,
    kBitpacked: () => /bitpacked/i,
    kPad: () => /pad/i,
    kSize: () => /size/i,
    kAlign: () => /align/i,
    kBitsize: () => /bitsize/i,
    kBitalign: () => /bitalign/i,
    kZeroinit: () => /zeroinit/i,
    kSync: () => /sync/i,
    kParallel: () => /parallel/i,
    kChunk: () => /chunk/i,
    kWildcard: () => "_",

    kAssignDivInt: () => /div=/i, // Unleashed
    kAssignMod: () => /mod=/i, // Unleashed
    kAssignShl: () => /shl=/i, // Unleashed
    kAssignShr: () => /shr=/i, // Unleashed

    identifier: () => /[&]?[a-zA-Z_]+[0-9_a-zA-Z]*/,

    _space: () => /[\s\r\n\t]+/,
    pp: () => /\{\$[^}]*\}/,
    comment: () =>
      token(
        choice(
          seq("//", /.*/),
          seq("{", /([^$}][^}]*)?/, "}"),
          /[(][*]([^*]*[*]+[^)*])*[^*]*[*]+[)]/,
        ),
      ),
  },
});
