/**::
 * Instantiate generic object
 */

ArrayList<String> list = new ArrayList<String>();
List<String> list1 = new ArrayList<>();

List<String> list2 = list;

list.add("First");
list.add("Second");

assertEquals("Second", list.get(1), "Error instantiating ArrayList<String>");
assertEquals("Second", list2.get(1), "Error assigning ArrayList<String> to List<String>");




/**::
 * nested type arguments close with >> and >>>
 */
interface Giver<T> {
    T give();
}

class Nest {
    Giver<Giver<Integer>> field = () -> () -> 1;

    void check() {
        Giver<Giver<Integer>> local = () -> () -> 2;
        Giver<Giver<Giver<Integer>>> three = () -> () -> () -> 3;
        ArrayList<ArrayList<String>> lists = new ArrayList<ArrayList<String>>();
        lists.add(new ArrayList<>());
        assertEquals(1, field.give().give(), "field with >>");
        assertEquals(2, local.give().give(), "local variable with >>");
        assertEquals(3, three.give().give().give(), "local variable with >>>");
        assertEquals(1, lists.size(), "new with >>");
        assertEquals(4, 16 >> 2, "shifting still works");
        assertEquals(2, 16 >>> 3, "unsigned shifting still works");
    }
}

new Nest().check();
