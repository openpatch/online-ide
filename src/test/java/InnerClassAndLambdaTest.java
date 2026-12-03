/**::
 * anonymous class
 */
class Value {int n = 0;}

Value v = new Value();

Runnable r = new Runnable(){
    void run(){
        v.n = 10;
    }
};

r.run();

assertEquals(10, v.n, "Access to local variable outside inner class");


/**::
 * inner class
 */

class Test {
    int i = 10;
    int j = 20;

    class Inner {
        int timesTen(int a){
            return a * i;
        }

        void alterJ(){
            j = 30;
        }
    }

    void run(){
        Inner inner = new Inner();
        assertEquals(50, inner.timesTen(5), "read access to field from outer class");

        inner.alterJ();
        assertEquals(30, j, "write access to field from inner class");
    }

}

new Test().run();


/**::
 * Lambda function
 */
interface FunctionalInterface1 {
    int times(int a, int b);
}

class Test2 {
    int calc(FunctionalInterface1 f1, int a, int b){
        return f1.times(a, b);
    }
}

int result = new Test2().calc((x, y) -> {return x * y;}, 5, 4);
assertEquals(20, result, "Lambda function test");

int k = 10;
int result2 = new Test2().calc((x, y) -> {return x * y * k;}, 5, 4);
assertEquals(200, result2, "Lambda function access to local variables outside");





/**::
 * this inside a lambda is the object around it
 */
interface Giver<T> {
    T give();
}

interface Action {
    void act();
}

class Counter {
    private int count = 3;

    private int twice() {
        return 2 * this.count;
    }

    void check() {
        Giver<Integer> field = () -> this.count;
        Giver<Integer> method = () -> this.twice();
        Giver<Counter> self = () -> this;
        Giver<Integer> nested = () -> {
            Giver<Integer> inner = () -> this.count + 1;
            return inner.give();
        };
        Action change = () -> { this.count = 7; };

        assertEquals(3, field.give(), "field through this in a lambda");
        assertEquals(6, method.give(), "method through this in a lambda");
        assertTrue(self.give() == this, "this in a lambda is the enclosing object");
        assertEquals(4, nested.give(), "this in a lambda inside a lambda");
        change.act();
        assertEquals(7, this.count, "writing a field through this in a lambda");

        // an anonymous class keeps a this of its own
        Giver<Object> anonymous = new Giver<Object>() {
            public Object give() {
                return this;
            }
        };
        assertTrue(anonymous.give() != this, "this in an anonymous class is that object");
    }
}

new Counter().check();


/**::
 * an expression lambda for a void method may be any expression statement
 */
interface Act {
    void act();
}

class Box {
    int n = 0;

    int bump() {
        n++;
        return n;
    }
}

Box b = new Box();
Act set = () -> b.n = 7;
set.act();
assertEquals(7, b.n, "assignment as the body of a void lambda");

Act increment = () -> b.n++;
increment.act();
assertEquals(8, b.n, "increment as the body of a void lambda");

Act call = () -> b.bump();
call.act();
assertEquals(9, b.n, "a call whose value is not used");


/**::
 * a lambda as the value of a return statement
 */
interface Number3 {
    int get();
}

interface Maker {
    Number3 make();
}

class Factory {
    Number3 three() {
        return () -> 3;
    }
}

assertEquals(3, new Factory().three().get(), "lambda returned from a method");

Maker maker = () -> () -> 4;
assertEquals(4, maker.make().get(), "lambda returning a lambda");

Maker blockMaker = () -> { return () -> 5; };
assertEquals(5, blockMaker.make().get(), "lambda returning a lambda from a block");


/**::
 * a value alone is not a statement, so it cannot be the body of a void lambda
 * { "expectedCompilationError": {"id": "no id", "line": 9} }
 */
interface Act2 {
    void act();
}

Act2 nothing = () -> 5;


/**::
 * anonymous class with constructor arguments, created in an instance method
 */
class Labeled {
    String label;
    int amount;

    Labeled(String label, int amount) {
        this.label = label;
        this.amount = amount;
    }

    String describe() {
        return label + amount;
    }
}

class Builder {
    Labeled build() {
        return new Labeled("apples", 3) {
            String describe() {
                return "anonymous " + label + amount;
            }
        };
    }
}

Builder b = new Builder();
assertEquals("anonymous apples3", b.build().describe(), "anonymous class gets the constructor arguments, not the outer object");
